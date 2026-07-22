"""Deep research runtime — wraps DeepsearchHarness core for the FastAPI app."""

from __future__ import annotations

import logging
import os
from pathlib import Path

import yaml

from app.core.config import settings
from app.research.core.context import ContextBuilder
from app.research.core.tool import ToolRegistry, build_default_registry, register_skill_tools
from app.research.hooks.builtin_hooks import build_default_hooks
from app.research.hooks.engine import HookEngine
from app.research.hooks.plan_completeness_hook import PlanCompletenessHook
from app.research.llm.client import LLMClient, ModelConfig, set_shared_config
from app.research.memory.store import MemoryStore
from app.research.utils.rate_limiter import DomainRateLimiter
from app.research.utils.session_storage import SessionStorage

logger = logging.getLogger(__name__)


def _project_root() -> Path:
    return Path(__file__).resolve().parents[3]


def _load_research_yaml() -> dict:
    path = Path(settings.RESEARCH_SETTINGS_PATH)
    if not path.is_absolute():
        path = _project_root() / path
    if not path.exists():
        logger.warning("Research settings not found at %s, using defaults", path)
        return {}
    with open(path) as f:
        return yaml.safe_load(f) or {}


def _tools_config(research_settings: dict) -> dict:
    tools = dict(research_settings.get("tools", {}))
    if settings.SEARXNG_URL:
        tools["searxng_url"] = settings.SEARXNG_URL
    return tools


class ResearchService:
    def __init__(self) -> None:
        self._initialized = False
        self.model_config: ModelConfig | None = None
        self.llm_client: LLMClient | None = None
        self.tool_registry: ToolRegistry | None = None
        self.context_builder = ContextBuilder()
        self.hook_engine: HookEngine | None = None
        self.memory_store: MemoryStore | None = None
        self.session_storage: SessionStorage | None = None
        self.rate_limiter: DomainRateLimiter | None = None
        self.runtime: dict = {}

    def _settings_path(self) -> Path:
        path = Path(settings.RESEARCH_SETTINGS_PATH)
        if not path.is_absolute():
            path = _project_root() / path
        return path

    async def startup(self) -> None:
        if self._initialized:
            return

        research_settings = _load_research_yaml()
        settings_path = self._settings_path()

        self.model_config = ModelConfig.from_settings(settings_path)
        if settings.DEEPSEEK_API_KEY:
            self.model_config.api_key = settings.DEEPSEEK_API_KEY
        if settings.RESEARCH_MODEL:
            self.model_config.default_model = settings.RESEARCH_MODEL
            self.model_config.side_query_model = settings.RESEARCH_MODEL
            self.model_config.fallback_model = settings.RESEARCH_MODEL
        if settings.RESEARCH_BASE_URL:
            self.model_config.base_url = settings.RESEARCH_BASE_URL

        os.environ.setdefault("DEEPSEEK_API_KEY", settings.DEEPSEEK_API_KEY or "")
        set_shared_config(self.model_config)

        limits = research_settings.get("limits", {})
        memory_cfg = research_settings.get("memory", {})
        skills_cfg = research_settings.get("skills", {})
        sessions_cfg = research_settings.get("sessions", {})
        tools_cfg = _tools_config(research_settings)

        cache_dir = Path(settings.RESEARCH_CACHE_DIR)
        if not cache_dir.is_absolute():
            cache_dir = _project_root() / cache_dir
        cache_dir.mkdir(parents=True, exist_ok=True)
        tools_cfg["cache_dir"] = str(cache_dir)

        sessions_dir = Path(settings.RESEARCH_SESSIONS_DIR)
        if not sessions_dir.is_absolute():
            sessions_dir = _project_root() / sessions_dir
        sessions_dir.mkdir(parents=True, exist_ok=True)

        memory_dir = Path(memory_cfg.get("base_dir", "./memory"))
        if not memory_dir.is_absolute():
            memory_dir = _project_root() / memory_dir
        memory_dir.mkdir(parents=True, exist_ok=True)

        memory_enabled = settings.RESEARCH_MEMORY_ENABLED or bool(
            memory_cfg.get("enabled", False)
        )
        skills_enabled = settings.RESEARCH_SKILLS_ENABLED or bool(
            skills_cfg.get("enabled", False)
        )
        if settings.RESEARCH_SKILLS_ENABLED:
            skills_cfg = dict(skills_cfg)
            skills_cfg["enabled"] = True
            skills_dirs = skills_cfg.get("dirs") or []
            if settings.RESEARCH_SKILLS_DIR not in skills_dirs:
                skills_cfg["dirs"] = [settings.RESEARCH_SKILLS_DIR, *skills_dirs]

        self.tool_registry = build_default_registry(tools_cfg)
        skills_count = (
            register_skill_tools(self.tool_registry, research_settings)
            if skills_enabled
            else 0
        )
        self.llm_client = LLMClient(self.model_config)
        self.hook_engine = HookEngine()
        for hook in build_default_hooks(research_settings.get("hooks", {})):
            self.hook_engine.register_stop_hook(hook)
        self.hook_engine.register_stop_hook(PlanCompletenessHook())
        self.memory_store = MemoryStore(base_dir=str(memory_dir))
        self.session_storage = SessionStorage(base_dir=str(sessions_dir))
        self.rate_limiter = DomainRateLimiter(
            max_per_minute=int(limits.get("rate_limit_per_domain", 30))
        )

        self.runtime = {
            "max_turns": int(limits.get("max_turns", 40)),
            "max_search": int(limits.get("max_search", 30)),
            "max_fetch": int(limits.get("max_fetch", 30)),
            "cache_dir": str(cache_dir),
            "max_query_length": 10000,
            "compact_threshold_tokens": int(
                limits.get("compact_threshold_tokens", 80000)
            ),
            "memory_enabled": memory_enabled,
            "max_relevant_memories": int(memory_cfg.get("max_relevant_memories", 5)),
            "skills_enabled": skills_enabled,
            "skills_count": skills_count,
        }
        self._initialized = True
        logger.info(
            "Research service ready (model=%s, searxng=%s)",
            self.model_config.default_model,
            tools_cfg.get("searxng_url"),
        )

    async def shutdown(self) -> None:
        if self.tool_registry is not None:
            await self.tool_registry.close_all()
        self._initialized = False

    def ensure_ready(self) -> None:
        if not self._initialized or self.llm_client is None or self.tool_registry is None:
            raise RuntimeError("Research service is not initialized")


research_service = ResearchService()
