"""OpenAI-compatible chat completion client (works with OpenAI, Gemini, Groq, OpenRouter, Ollama)."""
from __future__ import annotations

import json
import logging
from collections.abc import Iterator

import httpx

from app.core.config import get_settings

log = logging.getLogger(__name__)


class LLMError(RuntimeError):
    pass


class LLMClient:
    def __init__(self):
        s = get_settings()
        self.provider = s.llm_provider
        self.model = s.resolved_llm_model
        self.base_url = (s.resolved_llm_base_url or "").rstrip("/")
        self.temperature = s.llm_temperature
        self.max_tokens = s.llm_max_tokens
        headers = {"Content-Type": "application/json"}
        if s.llm_api_key:
            headers["Authorization"] = f"Bearer {s.llm_api_key}"
        if self.provider == "openrouter":
            headers["X-Title"] = "NEXUS"
        self._client = httpx.Client(headers=headers, timeout=httpx.Timeout(s.llm_timeout, connect=15))

    def _payload(self, messages: list[dict], stream: bool, **kw) -> dict:
        return {
            "model": self.model,
            "messages": messages,
            "temperature": kw.get("temperature", self.temperature),
            "max_tokens": kw.get("max_tokens", self.max_tokens),
            "stream": stream,
        }

    @staticmethod
    def _raise_for(resp: httpx.Response) -> None:
        if resp.status_code >= 400:
            try:
                body = resp.read().decode("utf-8", errors="ignore")
            except Exception:  # noqa: BLE001
                body = ""
            raise LLMError(f"LLM provider returned HTTP {resp.status_code}: {body[:500]}")

    def complete(self, messages: list[dict], **kw) -> str:
        try:
            resp = self._client.post(f"{self.base_url}/chat/completions", json=self._payload(messages, False, **kw))
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM request failed: {exc}") from exc
        self._raise_for(resp)
        data = resp.json()
        try:
            return data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError) as exc:
            raise LLMError(f"Unexpected LLM response: {str(data)[:300]}") from exc

    def stream(self, messages: list[dict], **kw) -> Iterator[str]:
        try:
            with self._client.stream(
                "POST", f"{self.base_url}/chat/completions", json=self._payload(messages, True, **kw)
            ) as resp:
                self._raise_for(resp)
                for line in resp.iter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        obj = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    choices = obj.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta", {}).get("content")
                    if delta:
                        yield delta
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM streaming failed: {exc}") from exc


_client: LLMClient | None = None


def get_llm() -> LLMClient | None:
    global _client
    if not get_settings().llm_enabled:
        return None
    if _client is None:
        _client = LLMClient()
    return _client
