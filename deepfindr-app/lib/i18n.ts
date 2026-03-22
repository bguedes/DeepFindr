/**
 * i18n — système de traduction léger sans dépendance externe
 * Langues : English (défaut) | Français
 * Usage : const t = useT() → t('key')
 */
import { useConfigStore } from '../stores/useConfigStore'

export type Language = 'en' | 'fr'

const en = {
  // === Navigation ===
  nav_chat: 'Chat',
  nav_sources: 'Sources',
  nav_dashboard: 'Dashboard',
  nav_settings: 'Settings',
  app_loading: 'Loading…',

  // === Startup ===
  startup_verifying: 'Verifying services…',
  startup_retry: 'Retry',
  startup_retrying: 'Verifying…',
  startup_install_ollama: 'Install Ollama → https://ollama.ai',
  startup_install_lmstudio: 'Install LM Studio → https://lmstudio.ai',
  startup_error_docker: 'Docker Desktop is not running. Open Docker Desktop and try again.',
  startup_error_llm: 'No LLM service available. Start Ollama (port 11434) or LM Studio (port 1234) and try again.',
  startup_error_qdrant: 'Qdrant is not available. Check that Docker Compose is running correctly.',

  // === Sources ===
  sources_title: 'Source Management',
  sources_refresh: 'Refresh',
  sources_bucket_label: 'Target bucket',
  sources_index_url: 'INDEX A URL',
  sources_index_github: 'INDEX A GITHUB REPO',
  sources_files_progress: 'FILES IN PROGRESS',
  sources_urls_progress: 'URLS IN PROGRESS',
  sources_github_progress: 'GITHUB REPOS IN PROGRESS',
  sources_indexed: 'INDEXED SOURCES',
  sources_empty: 'No indexed sources.',
  sources_empty_hint: 'Drop files above to get started.',
  sources_error_loading: 'Error loading sources',
  sources_error_ingest: 'Ingestion failed',
  sources_error_network: 'Network error',
  sources_error_crawl: 'Crawl failed',
  sources_error_github: 'GitHub fetch failed',
  sources_test_query_label: 'Test query:',

  // === DropZone ===
  dropzone_aria: 'File drop zone',
  dropzone_drag_active: 'Drop your files here',
  dropzone_default: 'Drag and drop your files',
  dropzone_choose: 'Choose files',
  dropzone_format_error: 'Unsupported format. Accepted formats: PDF, DOCX, PPTX, MD',

  // === UrlInput ===
  url_aria: 'URL to index',
  url_required: 'URL required',
  url_invalid: 'Invalid URL — must start with http:// or https://',
  url_depth_aria: 'Crawl scope',
  url_depth_this_page: 'This page',
  url_depth_full_site: 'Full site',
  url_crawl: 'Crawl',

  // === GitHubInput ===
  github_aria: 'GitHub repository URL',
  github_invalid: 'Invalid URL. Expected format: https://github.com/owner/repo',
  github_index: 'Index',

  // === IngestionProgress ===
  ingestion_in_progress: 'Ingesting…',
  ingestion_duplicate: 'Already indexed — skipped',
  ingestion_error: 'Ingestion failed',

  // === BucketSelector ===
  bucket_select_aria: 'Select a bucket',
  bucket_none: 'No bucket (global pool)',

  // === Dashboard ===
  dashboard_tab_sources: 'Indexed Sources',
  dashboard_tab_buckets: 'Buckets',
  dashboard_indexed_sources: 'INDEXED SOURCES',
  dashboard_delete_failed: 'Deletion failed',
  dashboard_reingest_failed: 'Re-ingestion failed',

  // === ServicesStatus ===
  services_title: 'Services Status',
  services_diagnose: 'Diagnose',
  services_diagnosing: 'Diagnosing…',
  services_hint: 'Click "Diagnose" to check the status of services.',
  services_error_docker: 'Docker Desktop is not running. Open Docker Desktop and try again.',
  services_error_ollama: 'Ollama is not available. Install it from https://ollama.ai then restart the app.',
  services_install_ollama: 'Install Ollama → https://ollama.ai',
  services_error_qdrant: "The Qdrant container is stopped. Click 'Restart' to relaunch it automatically.",
  services_error_backend: "The backend is stopped. Click 'Restart' to relaunch it automatically.",
  services_restart_failed: 'Restart failed. Check that Docker is running.',
  services_restart_error: 'Unexpected error during restart.',
  services_restarting: 'Restarting…',
  services_restart: 'Restart',
  services_last_checked: 'Last check:',
  services_available: 'available',
  services_unavailable: 'unavailable',

  // === Settings ===
  settings_title: 'Settings',
  settings_llm_provider: 'LLM Provider',
  settings_ollama_desc: 'Local models via Ollama (port 11434)',
  settings_lmstudio_desc: 'Local models via LM Studio (port 1234)',
  settings_llm_models: 'LLM Model',
  settings_models_loading: 'Loading models…',
  settings_models_none: 'No models detected — check that Ollama/LM Studio is running',
  settings_model: 'Model',
  settings_model_aria: 'LLM model',
  settings_model_not_configured: '— Not configured —',
  settings_model_note: 'Auto-selected: the best available model ranked by capability. You can override manually.',
  settings_docker_profile: 'Docker Hardware Profile',
  settings_mps_label: 'Apple Silicon (MPS)',
  settings_mps_desc: 'GPU Metal acceleration — MacBook M1/M2/M3/M4',
  settings_cuda_label: 'NVIDIA GPU (CUDA)',
  settings_cuda_desc: 'CUDA GPU acceleration — RTX/GTX',
  settings_cpu_label: 'CPU only',
  settings_cpu_desc: 'Compatible with all machines, reduced performance',
  settings_shortcut: 'Global keyboard shortcut',
  settings_shortcut_desc: 'Opens/closes the floating window from any application.',
  settings_shortcut_placeholder: 'e.g. CommandOrControl+Shift+Space',
  settings_shortcut_note: 'Electron format:',
  settings_staleness: 'Source freshness alerts',
  settings_staleness_desc: 'Number of days before a source is flagged as needing a refresh.',
  settings_staleness_aria: 'Freshness alert threshold (days)',
  settings_staleness_unit: 'days (default: 90)',
  settings_language: 'Language',
  settings_language_desc: 'Application display language.',
  settings_lang_en: 'English',
  settings_lang_fr: 'Français',
  settings_save: 'Save',
  settings_saved: 'Settings saved ✓',
  settings_save_error: 'Save failed',
  settings_shortcut_error: 'Invalid shortcut or already used by another application',

  // === Chat ===
  chat_empty_title: 'What do you want to know?',
  chat_empty_subtitle: 'Ask a question about your indexed documentation.',
  chat_placeholder: 'Your question… (Enter to send, Shift+Enter for new line)',
  chat_send: 'Send',
  chat_filters: 'Filters',
  chat_profile_placeholder: 'Client profile (e.g. regional bank, 500 VMs…)',
  chat_profile_clear: 'Clear',
  chat_profile_aria: 'Client profile',
  chat_profile_clear_aria: 'Clear client profile',
  chat_profile_active_label: 'Profile:',
  chat_filtered_by: 'Filtered:',
  chat_error_close: 'Dismiss',
  chat_date_from: 'from',

  // === Onboarding ===
  wizard_step_prerequisites: 'Prerequisites',
  wizard_step_profile: 'Profile',
  wizard_step_source: 'Source',
  wizard_step_test: 'Test',
  wizard_step_mcp: 'MCP',
  wizard_step_ready: 'Ready',
  wizard_prereq_title: 'Prerequisites',
  wizard_prereq_desc: 'Verifying software required to run DeepFindr',
  wizard_prereq_missing: 'Install missing software then click "Check again"',
  wizard_prereq_llm_missing: 'Install Ollama or LM Studio, then click "Check again"',
  wizard_prereq_llm_label: 'LLM Provider (Ollama or LM Studio)',
  wizard_prereq_ollama_active: 'Ollama active (preferred)',
  wizard_prereq_lmstudio_active: 'LM Studio active',
  wizard_check_again: 'Check again',
  wizard_checking: 'Checking…',
  wizard_continue: 'Continue',
  wizard_download: 'Download',
  wizard_install: 'Install',

  // === Wizard Step 2 — Hardware ===
  wizard_hw_detecting: 'Detecting hardware…',
  wizard_hw_title: 'Hardware Profile',
  wizard_hw_auto_detected: 'Auto-detected:',
  wizard_hw_starting_title: 'Starting services',
  wizard_hw_profile_label: 'Profile:',
  wizard_hw_error_title: 'Startup error',
  wizard_hw_error_start: 'Failed to start Docker services.',
  wizard_hw_error_docker: 'Error starting Docker.',
  wizard_hw_confirm: 'Confirm & Start',
  wizard_hw_retry: 'Retry',
  wizard_hw_confirm_aria: 'Confirm hardware profile',

  // === Wizard Step 3 — First Source ===
  wizard_source_title: 'First Source',
  wizard_source_desc: 'Paste a URL to index your first documentation',
  wizard_source_url_label: 'URL to index',
  wizard_source_url_aria: 'Source URL',
  wizard_source_ingesting: 'Indexing in progress…',
  wizard_source_ingest_error: 'Indexing failed. Check the URL and try again.',
  wizard_source_error_generic: 'Indexing error.',
  wizard_source_retry: 'Retry',
  wizard_source_retry_aria: 'Retry indexing',
  wizard_source_index: 'Index',
  wizard_source_index_aria: 'Index source',
  wizard_source_skip: 'Skip for now',

  // === Wizard Step 4 — Test Query ===
  wizard_test_title: 'Query Test',
  wizard_test_desc: 'Verify that the RAG pipeline is working correctly',
  wizard_test_question_label: 'Test question',
  wizard_test_default_question: 'What does the documentation I just indexed contain?',
  wizard_test_sourced: '✅ Sourced',
  wizard_test_llm: '⚠️ LLM',
  wizard_test_send: 'Send',
  wizard_test_send_aria: 'Send question',
  wizard_test_finish: 'Finish ✓',
  wizard_test_finish_aria: 'Finish wizard',

  // === Wizard Step 5 — MCP Setup ===
  wizard_mcp_title: 'MCP Setup',
  wizard_mcp_desc: 'Integrate DeepFindr in Cursor IDE — optional step',
  wizard_mcp_loading: 'Loading…',
  wizard_mcp_configure_desc: 'Set up MCP integration now to access DeepFindr directly from Cursor IDE.',
  wizard_mcp_token_ready: '✅ MCP token already generated',
  wizard_mcp_configure: 'Configure',
  wizard_mcp_skip: 'Skip',
  wizard_mcp_generating: 'Generating configuration…',
  wizard_mcp_success: '✅ Configuration generated successfully',
  wizard_mcp_config_file: 'Configuration file:',
  wizard_mcp_restart_cursor: 'Restart Cursor IDE to activate the MCP integration.',
  wizard_mcp_next_steps: 'Next steps:',
  wizard_mcp_continue: 'Continue ✓',
  wizard_mcp_retry: 'Retry',
  wizard_mcp_error_generic: 'MCP configuration failed.',
  wizard_mcp_error_docker: 'Error during MCP configuration.',

  // === Wizard Step 6 — Complete ===
  wizard_complete_title: 'DeepFindr is ready!',
  wizard_complete_desc: 'Your first source is indexed and the RAG pipeline is working. The main interface is opening now.',
  wizard_complete_opening: 'Opening interface…',
} as const

const fr: typeof en = {
  // === Navigation ===
  nav_chat: 'Chat',
  nav_sources: 'Sources',
  nav_dashboard: 'Dashboard',
  nav_settings: 'Paramètres',
  app_loading: 'Chargement…',

  // === Startup ===
  startup_verifying: 'Vérification des services…',
  startup_retry: 'Réessayer',
  startup_retrying: 'Vérification…',
  startup_install_ollama: 'Installer Ollama → https://ollama.ai',
  startup_install_lmstudio: 'Installer LM Studio → https://lmstudio.ai',
  startup_error_docker: "Docker Desktop n'est pas démarré. Ouvrez Docker Desktop et réessayez.",
  startup_error_llm: 'Aucun service LLM disponible. Démarrez Ollama (port 11434) ou LM Studio (port 1234) puis réessayez.',
  startup_error_qdrant: "Qdrant n'est pas disponible. Vérifiez que Docker Compose est lancé correctement.",

  // === Sources ===
  sources_title: 'Gestion des Sources',
  sources_refresh: 'Rafraîchir',
  sources_bucket_label: 'Bucket cible',
  sources_index_url: 'INDEXER UNE URL',
  sources_index_github: 'INDEXER UN REPO GITHUB',
  sources_files_progress: 'FICHIERS EN COURS',
  sources_urls_progress: 'URLS EN COURS',
  sources_github_progress: 'REPOS GITHUB EN COURS',
  sources_indexed: 'SOURCES INDEXÉES',
  sources_empty: 'Aucune source indexée.',
  sources_empty_hint: 'Glissez des fichiers ci-dessus pour commencer.',
  sources_error_loading: 'Erreur lors du chargement des sources',
  sources_error_ingest: "Échec d'ingestion",
  sources_error_network: 'Erreur réseau',
  sources_error_crawl: 'Échec du crawl',
  sources_error_github: 'Échec du fetch GitHub',
  sources_test_query_label: 'Requête test :',

  // === DropZone ===
  dropzone_aria: 'Zone de dépôt de fichiers',
  dropzone_drag_active: 'Déposez vos fichiers ici',
  dropzone_default: 'Glissez-déposez vos fichiers',
  dropzone_choose: 'Choisir des fichiers',
  dropzone_format_error: 'Format non supporté. Formats acceptés : PDF, DOCX, PPTX, MD',

  // === UrlInput ===
  url_aria: 'URL à indexer',
  url_required: 'URL requise',
  url_invalid: 'URL invalide — doit commencer par http:// ou https://',
  url_depth_aria: 'Profondeur de crawl',
  url_depth_this_page: 'Cette page',
  url_depth_full_site: 'Site complet',
  url_crawl: 'Crawler',

  // === GitHubInput ===
  github_aria: 'URL du dépôt GitHub',
  github_invalid: 'URL invalide. Format attendu : https://github.com/owner/repo',
  github_index: 'Indexer',

  // === IngestionProgress ===
  ingestion_in_progress: 'Ingestion en cours…',
  ingestion_duplicate: 'Fichier déjà indexé — ignoré',
  ingestion_error: "Échec de l'ingestion",

  // === BucketSelector ===
  bucket_select_aria: 'Sélectionner un bucket',
  bucket_none: 'Aucun bucket (pool global)',

  // === Dashboard ===
  dashboard_tab_sources: 'Sources indexées',
  dashboard_tab_buckets: 'Buckets',
  dashboard_indexed_sources: 'SOURCES INDEXÉES',
  dashboard_delete_failed: 'Suppression échouée',
  dashboard_reingest_failed: 'Réingestion échouée',

  // === ServicesStatus ===
  services_title: 'État des services',
  services_diagnose: 'Diagnostiquer',
  services_diagnosing: 'Diagnostic en cours…',
  services_hint: 'Cliquez sur "Diagnostiquer" pour vérifier l\'état des services.',
  services_error_docker: "Docker Desktop n'est pas démarré. Ouvrez Docker Desktop et réessayez.",
  services_error_ollama: "Ollama n'est pas disponible. Installez-le depuis https://ollama.ai puis redémarrez l'application.",
  services_install_ollama: 'Installer Ollama → https://ollama.ai',
  services_error_qdrant: "Le container Qdrant est arrêté. Cliquez 'Redémarrer' pour le relancer automatiquement.",
  services_error_backend: "Le backend est arrêté. Cliquez 'Redémarrer' pour le relancer automatiquement.",
  services_restart_failed: "Échec du redémarrage. Vérifiez que Docker est démarré.",
  services_restart_error: 'Erreur inattendue lors du redémarrage.',
  services_restarting: 'Redémarrage en cours…',
  services_restart: 'Redémarrer',
  services_last_checked: 'Dernier diagnostic :',
  services_available: 'disponible',
  services_unavailable: 'indisponible',

  // === Settings ===
  settings_title: 'Paramètres',
  settings_llm_provider: 'Fournisseur LLM',
  settings_ollama_desc: 'Modèles locaux via Ollama (port 11434)',
  settings_lmstudio_desc: 'Modèles locaux via LM Studio (port 1234)',
  settings_llm_models: 'Modèles LLM',
  settings_models_loading: 'Chargement des modèles…',
  settings_models_none: "Aucun modèle détecté — vérifiez qu'Ollama/LM Studio est démarré",
  settings_model: 'Modèle',
  settings_model_aria: 'Modèle LLM',
  settings_model_not_configured: '— Non configuré —',
  settings_model_note: 'Sélection automatique : le meilleur modèle disponible selon ses capacités. Modifiable manuellement.',
  settings_docker_profile: 'Profil matériel Docker',
  settings_mps_label: 'Apple Silicon (MPS)',
  settings_mps_desc: 'Accélération GPU Metal — MacBook M1/M2/M3/M4',
  settings_cuda_label: 'NVIDIA GPU (CUDA)',
  settings_cuda_desc: 'Accélération GPU CUDA — RTX/GTX',
  settings_cpu_label: 'CPU uniquement',
  settings_cpu_desc: 'Compatible toutes machines, performances réduites',
  settings_shortcut: 'Raccourci clavier global',
  settings_shortcut_desc: "Ouvre/ferme la fenêtre flottante depuis n'importe quelle application.",
  settings_shortcut_placeholder: 'ex : CommandOrControl+Shift+Space',
  settings_shortcut_note: 'Format Electron :',
  settings_staleness: 'Alertes fraîcheur des sources',
  settings_staleness_desc: "Nombre de jours avant qu'une source soit signalée comme nécessitant un rafraîchissement.",
  settings_staleness_aria: 'Seuil alerte fraîcheur (jours)',
  settings_staleness_unit: 'jours (défaut : 90)',
  settings_language: 'Langue',
  settings_language_desc: "Langue d'affichage de l'application.",
  settings_lang_en: 'English',
  settings_lang_fr: 'Français',
  settings_save: 'Sauvegarder',
  settings_saved: 'Paramètres sauvegardés ✓',
  settings_save_error: 'Échec de la sauvegarde',
  settings_shortcut_error: 'Raccourci invalide ou déjà utilisé par une autre application',

  // === Chat ===
  chat_empty_title: 'Que voulez-vous savoir ?',
  chat_empty_subtitle: 'Posez une question sur votre documentation indexée.',
  chat_placeholder: 'Votre question… (Entrée pour envoyer, Maj+Entrée pour retour à la ligne)',
  chat_send: 'Envoyer',
  chat_filters: 'Filtres',
  chat_profile_placeholder: 'Profil client (ex. banque régionale, 500 VMs…)',
  chat_profile_clear: 'Effacer',
  chat_profile_aria: 'Profil client',
  chat_profile_clear_aria: 'Effacer le profil client',
  chat_profile_active_label: 'Profil :',
  chat_filtered_by: 'Filtré :',
  chat_error_close: 'Fermer',
  chat_date_from: 'depuis',

  // === Onboarding ===
  wizard_step_prerequisites: 'Prérequis',
  wizard_step_profile: 'Profil',
  wizard_step_source: 'Source',
  wizard_step_test: 'Test',
  wizard_step_mcp: 'MCP',
  wizard_step_ready: 'Prêt',
  wizard_prereq_title: 'Prérequis',
  wizard_prereq_desc: 'Vérification des logiciels nécessaires au fonctionnement de DeepFindr',
  wizard_prereq_missing: 'Installez les logiciels manquants puis cliquez sur « Vérifier à nouveau »',
  wizard_prereq_llm_missing: 'Installez Ollama ou LM Studio puis cliquez sur « Vérifier à nouveau »',
  wizard_prereq_llm_label: 'Fournisseur LLM (Ollama ou LM Studio)',
  wizard_prereq_ollama_active: 'Ollama actif (préféré)',
  wizard_prereq_lmstudio_active: 'LM Studio actif',
  wizard_check_again: 'Vérifier à nouveau',
  wizard_checking: 'Vérification…',
  wizard_continue: 'Continuer',
  wizard_download: 'Télécharger',
  wizard_install: 'Installer',

  // === Wizard Step 2 — Hardware ===
  wizard_hw_detecting: 'Détection du matériel…',
  wizard_hw_title: 'Profil Matériel',
  wizard_hw_auto_detected: 'Détecté automatiquement :',
  wizard_hw_starting_title: 'Démarrage des services',
  wizard_hw_profile_label: 'Profil :',
  wizard_hw_error_title: 'Erreur de démarrage',
  wizard_hw_error_start: 'Échec du démarrage des services Docker.',
  wizard_hw_error_docker: 'Erreur lors du démarrage de Docker.',
  wizard_hw_confirm: 'Confirmer et démarrer',
  wizard_hw_retry: 'Réessayer',
  wizard_hw_confirm_aria: 'Confirmer le profil matériel',

  // === Wizard Step 3 — First Source ===
  wizard_source_title: 'Première Source',
  wizard_source_desc: 'Collez une URL pour indexer votre première documentation',
  wizard_source_url_label: 'URL à indexer',
  wizard_source_url_aria: 'URL de la source',
  wizard_source_ingesting: 'Ingestion en cours…',
  wizard_source_ingest_error: "L'ingestion a échoué. Vérifiez l'URL et réessayez.",
  wizard_source_error_generic: "Erreur lors de l'ingestion.",
  wizard_source_retry: 'Réessayer',
  wizard_source_retry_aria: "Réessayer l'ingestion",
  wizard_source_index: 'Ingérer',
  wizard_source_index_aria: 'Ingérer la source',
  wizard_source_skip: 'Passer pour l\'instant',

  // === Wizard Step 4 — Test Query ===
  wizard_test_title: 'Test de Requête',
  wizard_test_desc: 'Vérifiez que le pipeline RAG fonctionne correctement',
  wizard_test_question_label: 'Question test',
  wizard_test_default_question: "Que contient la documentation que je viens d'indexer ?",
  wizard_test_sourced: '✅ Sourcé',
  wizard_test_llm: '⚠️ LLM',
  wizard_test_send: 'Envoyer',
  wizard_test_send_aria: 'Envoyer la question',
  wizard_test_finish: 'Terminer ✓',
  wizard_test_finish_aria: 'Terminer le wizard',

  // === Wizard Step 5 — MCP Setup ===
  wizard_mcp_title: 'Configuration MCP',
  wizard_mcp_desc: 'Intégrez DeepFindr dans Cursor IDE — étape optionnelle',
  wizard_mcp_loading: 'Chargement…',
  wizard_mcp_configure_desc: "Configurez l'intégration MCP maintenant pour accéder à DeepFindr directement depuis Cursor IDE.",
  wizard_mcp_token_ready: '✅ Token MCP déjà généré',
  wizard_mcp_configure: 'Configurer',
  wizard_mcp_skip: 'Passer',
  wizard_mcp_generating: 'Génération de la configuration…',
  wizard_mcp_success: '✅ Configuration générée avec succès',
  wizard_mcp_config_file: 'Fichier de configuration :',
  wizard_mcp_restart_cursor: "Redémarrez Cursor IDE pour activer l'intégration MCP.",
  wizard_mcp_next_steps: 'Prochaines étapes :',
  wizard_mcp_continue: 'Continuer ✓',
  wizard_mcp_retry: 'Réessayer',
  wizard_mcp_error_generic: 'Échec de la génération de configuration MCP.',
  wizard_mcp_error_docker: 'Erreur lors de la configuration MCP.',

  // === Wizard Step 6 — Complete ===
  wizard_complete_title: 'DeepFindr est prêt !',
  wizard_complete_desc: "Votre première source est indexée et le pipeline RAG fonctionne. L'interface principale s'ouvre maintenant.",
  wizard_complete_opening: "Ouverture de l'interface en cours…",
}

export type TranslationKey = keyof typeof en

const translations: Record<Language, typeof en> = { en, fr }

/** Hook React — retourne la fonction de traduction t(key) selon la langue courante */
export function useT(): (key: TranslationKey) => string {
  const language = useConfigStore((s) => s.language)
  const dict = translations[language] ?? translations.en
  return (key: TranslationKey): string => dict[key] ?? en[key]
}
