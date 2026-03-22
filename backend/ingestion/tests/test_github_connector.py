"""
Tests — Story 2.3 : GitHubConnector + compute_repo_hash (FR-02)
Couvre : URL parsing, hash repo, fetch_repo_files (mock PyGitHub).
"""
import pytest
from unittest.mock import MagicMock, patch


# ---------------------------------------------------------------------------
# parse_github_url
# ---------------------------------------------------------------------------

class TestParseGithubUrl:
    def test_url_valide_retourne_owner_repo(self):
        """URL valide → (owner, repo_name)."""
        from ingestion.github_connector import parse_github_url
        owner, repo = parse_github_url("https://github.com/huggingface/transformers")
        assert owner == "huggingface"
        assert repo == "transformers"

    def test_url_avec_git_suffix(self):
        """URL avec .git → (owner, repo_name) sans .git."""
        from ingestion.github_connector import parse_github_url
        owner, repo = parse_github_url("https://github.com/owner/my-repo.git")
        assert owner == "owner"
        assert repo == "my-repo"

    def test_url_invalide_leve_value_error(self):
        """URL non-GitHub → ValueError."""
        from ingestion.github_connector import parse_github_url
        with pytest.raises(ValueError, match="invalide"):
            parse_github_url("https://gitlab.com/owner/repo")

    def test_url_sans_repo_leve_value_error(self):
        """URL GitHub sans nom de repo → ValueError."""
        from ingestion.github_connector import parse_github_url
        with pytest.raises(ValueError):
            parse_github_url("https://github.com/owner")

    def test_chaine_vide_leve_value_error(self):
        """Chaîne vide → ValueError."""
        from ingestion.github_connector import parse_github_url
        with pytest.raises(ValueError):
            parse_github_url("")

    def test_url_avec_point_dans_nom_repo(self):
        """Repo avec point dans le nom (ex: three.js) → accepté."""
        from ingestion.github_connector import parse_github_url
        owner, repo = parse_github_url("https://github.com/mrdoob/three.js")
        assert owner == "mrdoob"
        assert repo == "three.js"


# ---------------------------------------------------------------------------
# compute_repo_hash
# ---------------------------------------------------------------------------

class TestComputeRepoHash:
    def test_hash_reproductible(self):
        """Même URL → même hash."""
        from ingestion.deduplication import compute_repo_hash
        h1 = compute_repo_hash("https://github.com/owner/repo")
        h2 = compute_repo_hash("https://github.com/owner/repo")
        assert h1 == h2
        assert len(h1) == 64  # SHA256 hex

    def test_hash_normalise_casse(self):
        """URLs avec casse différente → même hash."""
        from ingestion.deduplication import compute_repo_hash
        h1 = compute_repo_hash("https://github.com/HuggingFace/Transformers")
        h2 = compute_repo_hash("https://github.com/huggingface/transformers")
        assert h1 == h2

    def test_hash_normalise_git_suffix(self):
        """URL avec .git suffix → même hash que sans."""
        from ingestion.deduplication import compute_repo_hash
        h1 = compute_repo_hash("https://github.com/owner/repo.git")
        h2 = compute_repo_hash("https://github.com/owner/repo")
        assert h1 == h2

    def test_hash_repos_differents(self):
        """Repos différents → hashs différents."""
        from ingestion.deduplication import compute_repo_hash
        h1 = compute_repo_hash("https://github.com/owner/repo-a")
        h2 = compute_repo_hash("https://github.com/owner/repo-b")
        assert h1 != h2


# ---------------------------------------------------------------------------
# _is_supported_file
# ---------------------------------------------------------------------------

class TestIsSupportedFile:
    def test_fichier_md_supporte(self):
        from ingestion.github_connector import _is_supported_file
        assert _is_supported_file("docs/guide.md") is True

    def test_fichier_python_supporte(self):
        from ingestion.github_connector import _is_supported_file
        assert _is_supported_file("src/main.py") is True

    def test_readme_sans_extension_supporte(self):
        from ingestion.github_connector import _is_supported_file
        assert _is_supported_file("README") is True
        assert _is_supported_file("README.md") is True
        assert _is_supported_file("README.rst") is True

    def test_binaire_non_supporte(self):
        from ingestion.github_connector import _is_supported_file
        assert _is_supported_file("image.png") is False
        assert _is_supported_file("archive.zip") is False
        assert _is_supported_file("binary.exe") is False

    def test_extension_inconnue_non_supportee(self):
        from ingestion.github_connector import _is_supported_file
        assert _is_supported_file("data.parquet") is False


# ---------------------------------------------------------------------------
# GitHubConnector.fetch_repo_files
# ---------------------------------------------------------------------------

class TestGitHubConnectorFetchRepoFiles:
    def _make_tree_element(self, path: str, size: int, etype: str = "blob") -> MagicMock:
        elem = MagicMock()
        elem.type = etype
        elem.path = path
        elem.size = size
        return elem

    def _make_file_content(self, text: str) -> MagicMock:
        content = MagicMock()
        content.decoded_content = text.encode("utf-8")
        return content

    def test_fetch_reussi_retourne_chunks_et_count(self):
        """Fetch réussi → retourne (chunks, files_indexed > 0)."""
        from ingestion.github_connector import GitHubConnector

        mock_repo = MagicMock()
        mock_repo.private = False
        mock_repo.default_branch = "main"

        tree_elem = self._make_tree_element("README.md", 500)
        mock_tree = MagicMock()
        mock_tree.tree = [tree_elem]
        mock_repo.get_git_tree.return_value = mock_tree

        file_content = self._make_file_content("# Hello\nThis is a README with content.")
        mock_repo.get_contents.return_value = file_content

        with patch("ingestion.github_connector.GitHubConnector.__init__", return_value=None), \
             patch("ingestion.github_connector.parse_github_url", return_value=("owner", "repo")):

            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.return_value = mock_repo
            connector._max_bytes = 1024 * 1024

            chunks, files_indexed = connector.fetch_repo_files("https://github.com/owner/repo")

        assert files_indexed == 1
        assert len(chunks) == 1
        assert chunks[0].title == "README.md"
        assert "Hello" in chunks[0].text

    def test_repo_prive_leve_permission_error(self):
        """Repo privé → PermissionError."""
        from ingestion.github_connector import GitHubConnector

        mock_repo = MagicMock()
        mock_repo.private = True

        with patch("ingestion.github_connector.parse_github_url", return_value=("owner", "private-repo")):
            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.return_value = mock_repo
            connector._max_bytes = 1024 * 1024

            with pytest.raises(PermissionError, match="privé"):
                connector.fetch_repo_files("https://github.com/owner/private-repo")

    def test_fichier_trop_grand_filtre(self):
        """Fichier > max_bytes → ignoré, pas inclus dans chunks."""
        from ingestion.github_connector import GitHubConnector

        mock_repo = MagicMock()
        mock_repo.private = False
        mock_repo.default_branch = "main"

        # Fichier trop grand (2 Mo > 1 Mo max)
        big_elem = self._make_tree_element("large_file.py", 2 * 1024 * 1024)
        small_elem = self._make_tree_element("small.py", 100)

        mock_tree = MagicMock()
        mock_tree.tree = [big_elem, small_elem]
        mock_repo.get_git_tree.return_value = mock_tree

        small_content = self._make_file_content("def hello(): pass  # small python file")
        mock_repo.get_contents.return_value = small_content

        with patch("ingestion.github_connector.parse_github_url", return_value=("owner", "repo")):
            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.return_value = mock_repo
            connector._max_bytes = 1024 * 1024  # 1 Mo

            chunks, files_indexed = connector.fetch_repo_files("https://github.com/owner/repo")

        # Seul le petit fichier est indexé
        assert files_indexed == 1
        assert all(c.title == "small.py" for c in chunks)

    def test_repo_introuvable_leve_permission_error(self):
        """Repo 404 → PermissionError."""
        from ingestion.github_connector import GitHubConnector
        from github import UnknownObjectException

        with patch("ingestion.github_connector.parse_github_url", return_value=("owner", "missing")):
            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.side_effect = UnknownObjectException(404, {}, {})
            connector._max_bytes = 1024 * 1024

            with pytest.raises(PermissionError):
                connector.fetch_repo_files("https://github.com/owner/missing")

    def test_rate_limit_sur_get_git_tree_leve_runtime_error(self):
        """RateLimitExceededException sur get_git_tree → RuntimeError."""
        from ingestion.github_connector import GitHubConnector
        from github import RateLimitExceededException

        mock_repo = MagicMock()
        mock_repo.private = False
        mock_repo.default_branch = "main"
        mock_repo.get_git_tree.side_effect = RateLimitExceededException(403, {}, {})

        with patch("ingestion.github_connector.parse_github_url", return_value=("owner", "repo")):
            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.return_value = mock_repo
            connector._max_bytes = 1024 * 1024

            with pytest.raises(RuntimeError, match="[Rr]ate"):
                connector.fetch_repo_files("https://github.com/owner/repo")

    def test_rate_limit_sur_get_contents_leve_runtime_error(self):
        """RateLimitExceededException pendant get_contents → RuntimeError."""
        from ingestion.github_connector import GitHubConnector
        from github import RateLimitExceededException

        mock_repo = MagicMock()
        mock_repo.private = False
        mock_repo.default_branch = "main"

        tree_elem = self._make_tree_element("README.md", 500)
        mock_tree = MagicMock()
        mock_tree.tree = [tree_elem]
        mock_repo.get_git_tree.return_value = mock_tree
        mock_repo.get_contents.side_effect = RateLimitExceededException(403, {}, {})

        with patch("ingestion.github_connector.parse_github_url", return_value=("owner", "repo")):
            connector = GitHubConnector.__new__(GitHubConnector)
            connector._github = MagicMock()
            connector._github.get_repo.return_value = mock_repo
            connector._max_bytes = 1024 * 1024

            with pytest.raises(RuntimeError, match="[Rr]ate"):
                connector.fetch_repo_files("https://github.com/owner/repo")
