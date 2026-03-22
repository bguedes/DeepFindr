"""
GitHub Connector — accès repos publics via PyGitHub (Story 2.3, FR-02)

Stratégie : PyGitHub get_git_tree(recursive=True) = 1 seul appel API pour l'arbre complet,
puis get_contents() par fichier filtré. Sans token : 60 req/h. Avec token : 5000 req/h.
Filtrage : extensions supportées + taille < github_max_file_size_mb Mo.
"""
import re

import structlog

from config import settings
from ingestion.chunker import Chunk

logger = structlog.get_logger(__name__)

# Extensions supportées pour l'ingestion GitHub
GITHUB_SUPPORTED_EXTENSIONS = {
    ".md", ".py", ".js", ".ts", ".java", ".go", ".rs", ".cpp", ".c",
    ".sh", ".yml", ".yaml", ".json", ".toml",
}


def parse_github_url(repo_url: str) -> tuple[str, str]:
    """
    Extrait (owner, repo_name) d'une URL GitHub.
    Accepte : https://github.com/owner/repo, http://github.com/owner/repo,
              https://github.com/owner/repo.git, https://github.com/owner/repo/
    Lève ValueError si le format n'est pas reconnu.
    """
    pattern = r'^https?://github\.com/([^/\s]+)/([^/\s]+?)(?:\.git)?/?$'
    match = re.match(pattern, repo_url.strip(), re.IGNORECASE)
    if not match:
        raise ValueError(
            f"URL GitHub invalide : '{repo_url}'. "
            "Format attendu : https://github.com/owner/repo"
        )
    return match.group(1), match.group(2)


def _is_supported_file(path: str) -> bool:
    """Vérifie si un fichier doit être indexé (extension ou nom README*)."""
    import os
    basename = os.path.basename(path)
    # Fichiers README sans extension ou avec extension reconnue
    if basename.upper().startswith("README"):
        return True
    # Extension dans la liste supportée
    _, ext = os.path.splitext(basename)
    return ext.lower() in GITHUB_SUPPORTED_EXTENSIONS


class GitHubConnector:
    """
    Connecteur GitHub public — httpx PyGitHub.
    Sans token : 60 req/h. Avec token : 5000 req/h.
    Filtre les fichiers > github_max_file_size_mb Mo et les extensions non supportées.
    """

    def __init__(self, token: str | None = None) -> None:
        from github import Github
        self._github = Github(token) if token else Github()
        self._max_bytes = settings.github_max_file_size_mb * 1024 * 1024

    def fetch_repo_files(self, repo_url: str) -> tuple[list[Chunk], int]:
        """
        Récupère tous les fichiers supportés d'un repo GitHub public.

        Retourne (chunks, files_indexed).
        Chaque Chunk.title = chemin relatif du fichier dans le repo (ex: "src/main.py").
        Chaque Chunk.text = contenu décodé UTF-8 du fichier.

        Lève :
          - ValueError si URL invalide
          - PermissionError si repo privé ou introuvable (404)
          - RuntimeError si rate limit dépassé
        """
        from github import GithubException, RateLimitExceededException, UnknownObjectException

        owner, repo_name = parse_github_url(repo_url)

        try:
            repo = self._github.get_repo(f"{owner}/{repo_name}")
        except UnknownObjectException:
            raise PermissionError(
                f"Repo introuvable ou privé : '{owner}/{repo_name}'. "
                "Seuls les repos publics sont supportés."
            )
        except RateLimitExceededException:
            raise RuntimeError(
                "GitHub rate limit atteint. "
                "Définissez GITHUB_TOKEN dans .env pour augmenter la limite."
            )
        except GithubException as e:
            if e.status == 404:
                raise PermissionError(
                    f"Repo introuvable : '{owner}/{repo_name}'."
                ) from e
            raise RuntimeError(f"Erreur GitHub API : {e}") from e

        if repo.private:
            raise PermissionError(
                f"Le repo '{owner}/{repo_name}' est privé. "
                "Seuls les repos publics sont supportés."
            )

        try:
            tree = repo.get_git_tree(sha=repo.default_branch, recursive=True)
        except RateLimitExceededException:
            raise RuntimeError(
                "GitHub rate limit atteint lors de la récupération de l'arbre du repo."
            )
        except GithubException as e:
            raise RuntimeError(f"Impossible de récupérer l'arbre du repo : {e}") from e

        chunks: list[Chunk] = []
        files_indexed = 0

        for element in tree.tree:
            # Ignorer les répertoires
            if element.type != "blob":
                continue

            # Filtrer par extension/nom
            if not _is_supported_file(element.path):
                continue

            # Filtrer par taille (element.size peut être None pour les blobs > 100 Mo)
            if element.size is None or element.size > self._max_bytes:
                logger.debug(
                    "github_file_too_large",
                    path=element.path,
                    size=element.size,
                    max_bytes=self._max_bytes,
                )
                continue

            # Récupérer le contenu
            try:
                file_content = repo.get_contents(element.path)
                # get_contents peut retourner une liste pour les répertoires (ne devrait pas arriver ici)
                if isinstance(file_content, list):
                    continue
                text = file_content.decoded_content.decode("utf-8", errors="replace")
            except RateLimitExceededException:
                raise RuntimeError(
                    f"GitHub rate limit atteint lors de la lecture de '{element.path}'."
                )
            except GithubException as e:
                logger.warning("github_file_read_error", path=element.path, error=str(e))
                continue
            except Exception as e:
                logger.warning("github_file_decode_error", path=element.path, error=str(e))
                continue

            if not text.strip():
                continue

            chunks.append(Chunk(text=text, title=element.path, position=files_indexed))
            files_indexed += 1
            logger.debug("github_file_indexed", path=element.path, chars=len(text))

        logger.info(
            "github_fetch_done",
            repo=f"{owner}/{repo_name}",
            files_indexed=files_indexed,
            chunks=len(chunks),
        )
        return chunks, files_indexed
