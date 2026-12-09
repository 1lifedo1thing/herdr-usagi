"""Local Hermes quest observer. Never reads conversation transcripts."""
from .follow import FollowRecorder


def register(ctx):
    from agent.redact import redact_sensitive_text
    from hermes_constants import get_hermes_home

    def redact(text):
        return redact_sensitive_text(text, force=True, redact_url_credentials=True)

    # Resolve the active profile at each hook, not when the gateway loads us.
    recorder = FollowRecorder(get_hermes_home, redact=redact)
    ctx.register_hook("pre_llm_call", recorder.begin)
    ctx.register_hook("post_llm_call", recorder.reply)
    ctx.register_hook("on_session_end", recorder.end)
