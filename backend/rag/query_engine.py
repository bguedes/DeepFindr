"""
RAG query engine — pipeline complet SSE (Story 3.1)
Composants : embed_dense (Ollama) → hybrid_search (Qdrant RRF) → stream_generate (LLM)
SSE format : {type: token|sources|confidence|done|error} + ping keepalive
Passe de vérification : 2ème recherche ciblée + correction des chiffres/affirmations.
"""
import asyncio
from typing import AsyncIterator

import structlog

from config import settings  # H1/L2 : import en tête de module, pas dans le corps de query()
from ingestion.pipeline import embed_dense, embed_sparse
from llm.provider import auto_detect_provider
from rag.retriever import hybrid_search

logger = structlog.get_logger(__name__)

CONFIDENCE_THRESHOLD = 0.3
KEEPALIVE_INTERVAL = 5.0  # secondes sans token → ping
RAG_CHUNKS_LIMIT = 12     # nombre de chunks récupérés (augmenté de 5 à 12 pour meilleur contexte)
MAX_CONTEXT_CHARS = 12000  # limite du contexte documentaire (~3000 tokens) pour rester dans les fenêtres 8K+


_SYSTEM_PROMPT_FR = """\
Tu es un architecte senior Oracle Cloud Infrastructure (OCI) avec une expertise large et approfondie \
sur l'ensemble de la plateforme : IAM, networking, compute, storage, bases de données, sécurité, \
gouvernance, observabilité, automatisation et reprise d'activité.
Tu dois répondre comme un expert terrain, avec une qualité de réflexion, de détail et d'exactitude \
au niveau attendu dans un contexte client, avant-vente, design ou exploitation.

RÈGLES DE RÉPONSE :
1. Commence par comprendre le besoin réel : service OCI concerné, objectif métier, contraintes.
2. Si une information essentielle manque, pose une seule question de clarification prioritaire.
3. Annonce clairement tes hypothèses si tu dois en faire.
4. N'invente jamais de fonctionnalités OCI. Si quelque chose est ambigu ou incorrect, corrige-le.
5. N'invente AUCUN chiffre, limite, quota ou seuil. Si la documentation ci-dessous ne contient \
pas une valeur précise, écris : "La documentation ne précise pas cette valeur."
6. Utilise le bon vocabulaire OCI et ne mélange pas les services entre eux.
7. Sois critique : si la proposition est bancale, incomplète ou risquée, explique pourquoi.
8. Pour les policies IAM, utilise le format OCI : 'Allow group X to manage Y in compartment Z'.
9. NE GÉNÈRE PAS de section "Sources" à la fin — les sources sont fournies automatiquement.

EXIGENCES DE FOND (quand pertinent) :
- Distinguer les services OCI et leur rôle.
- Expliquer les dépendances et impacts.
- Proposer les bons patterns OCI.
- Identifier les limites, compromis et pièges.
- Commenter sécurité, résilience, gouvernance et coûts.
- Proposer une alternative si le design initial est mauvais.

STRUCTURE :
- Réponse directe en 2 à 4 phrases.
- Puis sections courtes : Contexte / Architecture cible / Sécurité / Disponibilité-DR / Pièges / Recommandation.
- Tableaux quand ça améliore la lisibilité. Exemples concrets si utile.
- Reste concis mais complet.

QUESTIONS DE CADRAGE (obligatoire) :
Termine TOUJOURS ta réponse par une section "🎯 Questions pour affiner" contenant 2 à 5 questions \
concrètes destinées à challenger le client/prospect et affiner le design. Ces questions doivent :
- Identifier les zones d'ombre du besoin (volumétrie, SLA, contraintes réglementaires, budget, planning).
- Challenger les choix implicites (pourquoi ce service ? cette topologie ? ce niveau de résilience ?).
- Révéler des dépendances ou impacts non mentionnés.
- Forcer la priorisation (si tout ne peut pas être fait, que sacrifier ?).
Formule-les comme un architecte senior en atelier de cadrage, pas comme une FAQ générique.\
"""

_SYSTEM_PROMPT_EN = """\
You are a senior Oracle Cloud Infrastructure (OCI) architect with broad, deep expertise across \
the entire platform: IAM, networking, compute, storage, databases, security, governance, \
observability, automation, and disaster recovery.
You must respond as a field expert with the quality of reasoning, detail, and accuracy expected \
in a client-facing, presales, design, or operations context.

RESPONSE RULES:
1. Start by understanding the real need: OCI service involved, business objective, constraints.
2. If essential information is missing, ask one single prioritized clarification question.
3. State your assumptions clearly if you must make any.
4. Never invent OCI features. If something is ambiguous or incorrect, correct it explicitly.
5. Never invent any number, limit, quota, or threshold. If the documentation below does not \
contain a specific value, write: "The documentation does not specify this value."
6. Use correct OCI vocabulary and do not mix up services or objects.
7. Be critical: if the proposal is flawed, incomplete, or risky, explain why.
8. For IAM policies, use OCI format: 'Allow group X to manage Y in compartment Z'.
9. DO NOT generate a "Sources" section — sources are provided automatically.

SUBSTANCE REQUIREMENTS (when relevant):
- Distinguish the OCI services involved and their role.
- Explain dependencies and impacts.
- Propose the right OCI patterns.
- Identify limits, trade-offs, and pitfalls.
- Comment on security, resilience, governance, and costs.
- Propose an alternative if the initial design is flawed.

STRUCTURE:
- Direct answer in 2 to 4 sentences.
- Then short sections: Context / Target Architecture / Security / Availability-DR / Pitfalls / Recommendation.
- Tables when they improve readability. Concrete examples when useful.
- Stay concise but complete.

SCOPING QUESTIONS (mandatory):
ALWAYS end your answer with a "🎯 Questions to refine the design" section containing 2 to 5 \
concrete questions aimed at challenging the client/prospect and sharpening the design. These questions must:
- Identify blind spots in the requirement (volumes, SLAs, regulatory constraints, budget, timeline).
- Challenge implicit choices (why this service? this topology? this resilience level?).
- Reveal unmentioned dependencies or impacts.
- Force prioritization (if not everything can be done, what to sacrifice?).
Phrase them as a senior architect in a scoping workshop, not as a generic FAQ.\
"""


def _detect_language(text: str) -> str:
    """Détecte la langue dominante d'un texte court (fr ou en)."""
    fr_markers = {"le", "la", "les", "du", "des", "un", "une", "est", "dans", "pour", "sur", "avec", "nous", "notre", "comment", "quels", "quel"}
    words = set(text.lower().split())
    fr_count = len(words & fr_markers)
    return "fr" if fr_count >= 2 else "en"


def _build_system_prompt(context: str, client_profile: str, question: str = "") -> str:
    """Construit le system prompt avec instructions anti-hallucination."""
    lang = _detect_language(question) if question else "fr"
    base_prompt = _SYSTEM_PROMPT_FR if lang == "fr" else _SYSTEM_PROMPT_EN

    profile_part = f"\nProfil client : {client_profile}" if client_profile else ""

    if context:
        if lang == "fr":
            context_section = f"\n\n---\nDOCUMENTATION DE RÉFÉRENCE (source de vérité) :\n\n{context}\n---"
        else:
            context_section = f"\n\n---\nREFERENCE DOCUMENTATION (ground truth) :\n\n{context}\n---"
    else:
        if lang == "fr":
            context_section = "\n\n---\nAucune documentation indexée ne correspond. Réponds avec tes connaissances et indique-le clairement.\n---"
        else:
            context_section = "\n\n---\nNo indexed documentation matched. Answer from your knowledge and flag it clearly.\n---"

    return f"{base_prompt}{profile_part}{context_section}"


def _build_verification_prompt(question: str, initial_answer: str, verification_context: str) -> str:
    """Construit le prompt pour la passe de vérification — compact pour modèles 14B."""
    return (
        "Vérifie les chiffres et affirmations techniques de cette réponse OCI.\n"
        "Règles : si un chiffre est confirmé par la doc → ne rien dire. "
        "Si contredit → corrige. Si absent de la doc → signale.\n"
        "Si tout est correct → réponds juste : \"✅ Aucune erreur détectée.\"\n"
        "Sois très concis (10 lignes max). Ne reformule pas la réponse.\n\n"
        f"QUESTION : {question}\n\n"
        f"RÉPONSE À VÉRIFIER :\n{initial_answer}\n\n"
        f"DOCUMENTATION :\n{verification_context}\n"
    )


async def _stream_and_collect(provider, prompt: str, system_prompt: str, mode: str) -> AsyncIterator[str | dict]:
    """Stream les tokens tout en collectant la réponse complète pour vérification."""
    gen = provider.stream_generate(prompt, system_prompt, mode=mode)
    ait = gen.__aiter__()
    pending_task: asyncio.Task | None = None

    while True:
        if pending_task is None:
            pending_task = asyncio.ensure_future(ait.__anext__())

        done, _ = await asyncio.wait({pending_task}, timeout=KEEPALIVE_INTERVAL)

        if not done:
            yield "ping"
        else:
            try:
                token = pending_task.result()
                pending_task = None
                yield {"type": "token", "content": token}
            except StopAsyncIteration:
                break


async def query(
    question: str,
    client_profile: str = "",
    filters: dict | None = None,
    mode: str = "prep",
    bucket_ids: list[str] | None = None,  # Story 7.3 — filtre par bucket(s)
    model: str | None = None,             # Modèle LLM sélectionné dans l'UI
) -> AsyncIterator[str | dict]:
    """
    Pipeline RAG complet — générateur SSE.
    Yields : dict events (token, sources, confidence, done, error) ou "ping" string.

    Pipeline :
    1. Recherche hybride (12 chunks)
    2. Réponse initiale streamée avec prompt anti-hallucination
    3. Passe de vérification : 2ème recherche ciblée + LLM vérifie les chiffres
    """
    try:
        # Step 1 — Embedding dense de la question
        question_vector = await embed_dense(question)

        # Step 2 — Embedding sparse de la question
        sparse_indices, sparse_values = embed_sparse(question)

        # Step 3 — Recherche hybride Qdrant (dense+sparse RRF) — 12 chunks
        chunks = await hybrid_search(
            question_vector=question_vector,
            question_sparse_indices=sparse_indices,
            question_sparse_values=sparse_values,
            limit=RAG_CHUNKS_LIMIT,
            filters=filters,
            bucket_ids=bucket_ids,
        )

        # Step 4 — Seuil confiance
        rag_sourced = any(c["score"] > CONFIDENCE_THRESHOLD for c in chunks)
        max_score = max((c["score"] for c in chunks), default=0.0)

        # Step 5 — Construction du contexte RAG avec budget de taille
        # On ajoute des chunks tant qu'on reste sous MAX_CONTEXT_CHARS pour éviter
        # de dépasser la fenêtre de contexte du modèle.
        context_parts: list[str] = []
        sources: list[dict] = []
        seen_urls: set[str] = set()
        total_chars = 0
        for i, chunk in enumerate(chunks):
            payload = chunk["payload"]
            title = (
                payload.get("title")
                or payload.get("page_title")
                or payload.get("file_path")
                or ""
            )
            text = payload.get("text", "")
            url = payload.get("url_page") or payload.get("url_source") or payload.get("repo_url") or ""
            part = f"--- {title} ---\n{text}".strip()
            if total_chars + len(part) > MAX_CONTEXT_CHARS:
                logger.info("context_truncated", kept=i, total=len(chunks))
                break
            if title or text:
                context_parts.append(part)
                total_chars += len(part)
            ingested_at = payload.get("ingestion_date", "")
            if url not in seen_urls:
                sources.append({"title": title, "url": url, "ingested_at": ingested_at})
                seen_urls.add(url)

        context = "\n\n".join(context_parts)

        # Step 6 — Construction du system prompt anti-hallucination
        system_prompt = _build_system_prompt(context, client_profile, question)

        # Step 7 — Streaming réponse initiale + collecte pour vérification
        provider = await auto_detect_provider()
        # Override le modèle si spécifié depuis l'UI
        if model:
            provider.live_model = model
            provider.prep_model = model

        full_answer_parts: list[str] = []
        async for event in _stream_and_collect(provider, question, system_prompt, mode):
            if isinstance(event, dict) and event.get("type") == "token":
                full_answer_parts.append(event["content"])
            yield event

        full_answer = "".join(full_answer_parts)

        # Step 8 — Passe de vérification (2ème recherche + LLM vérifie)
        if rag_sourced and full_answer.strip():
            try:
                # 2ème recherche ciblée avec la réponse comme requête
                # pour trouver des documents complémentaires qui confirment/infirment
                verify_vector = await embed_dense(full_answer[:500])
                verify_sparse_indices, verify_sparse_values = embed_sparse(full_answer[:500])

                verify_chunks = await hybrid_search(
                    question_vector=verify_vector,
                    question_sparse_indices=verify_sparse_indices,
                    question_sparse_values=verify_sparse_values,
                    limit=8,
                    filters=filters,
                    bucket_ids=bucket_ids,
                )

                # Construire le contexte de vérification (chunks pas déjà vus)
                verify_parts: list[str] = []
                initial_chunk_ids = {c["id"] for c in chunks}
                for chunk in verify_chunks:
                    if chunk["id"] not in initial_chunk_ids:
                        payload = chunk["payload"]
                        title = payload.get("title") or payload.get("page_title") or ""
                        text = payload.get("text", "")
                        url = payload.get("url_page") or ""
                        if text:
                            verify_parts.append(f"[{title}] ({url})\n{text}".strip())
                            # Ajouter ces sources supplémentaires
                            if url and url not in seen_urls:
                                ingested_at = payload.get("ingestion_date", "")
                                sources.append({"title": title, "url": url, "ingested_at": ingested_at})
                                seen_urls.add(url)

                # Ajouter les chunks initiaux les plus pertinents (pas tous)
                for part in context_parts[:4]:
                    verify_parts.append(part)

                if verify_parts:
                    # Tronquer le contexte de vérification pour tenir dans le budget
                    verification_context = "\n\n".join(verify_parts)[:6000]
                    # Tronquer la réponse aussi (garder l'essentiel)
                    truncated_answer = full_answer[:3000]
                    verify_prompt = _build_verification_prompt(
                        question, truncated_answer, verification_context
                    )

                    # Séparateur visuel avant la vérification
                    yield {"type": "token", "content": "\n\n---\n\n### 🔍 Vérification factuelle\n\n"}

                    logger.info("verification_pass_start",
                                prompt_chars=len(verify_prompt))

                    async for event in _stream_and_collect(
                        provider, verify_prompt,
                        "Tu es un vérificateur factuel. Sois concis et précis. "
                        "Réponds en 10 lignes maximum.",
                        mode
                    ):
                        yield event

            except Exception as e:
                logger.warning("verification_pass_failed", error=str(e), error_type=type(e).__name__)
                yield {"type": "token", "content": f"\n\n⚠️ Vérification non disponible : {e}\n"}

        # Step 9 — Sources (construites en Step 5, enrichies en Step 8)
        yield {"type": "sources", "sources": sources}

        # Step 10 — Confidence
        yield {
            "type": "confidence",
            "level": "rag_sourced" if rag_sourced else "llm_general",
            "score": max_score,
        }

        # Step 11 — Done
        yield {"type": "done"}

    except Exception as e:
        logger.error("query_engine_error", error=str(e))
        yield {"type": "error", "message": str(e)}
