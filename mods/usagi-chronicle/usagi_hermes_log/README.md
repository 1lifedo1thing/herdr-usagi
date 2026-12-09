# Hermes Adventure Log

Copy this folder into the active local Hermes profile's `plugins/` directory as `usagi-hermes-log`, then run `hermes plugins enable usagi-hermes-log`.

Turn on **Enable Hermes Quest Log** in **Usagi Settings → Hooks**. Every completed turn from a newly created local Hermes conversation in that profile appears in the regular Adventure Log with a short prompt and final-reply preview. This works whether Hermes is launched from a Herdr tab or directly from a shell. New conversations are captured automatically; no per-conversation setup is needed.

The setting is off by default. It captures only conversations created while enabled; turning it off stops new capture, and turning it back on does not adopt conversations already in progress. Existing sessions, branches, and sessions from remote or messaging surfaces are not included. The Adventure Log shows one session-owned quest per successful turn and omits duplicate status-only terminal start/completion rows from each logging period. Terminal help and errors remain visible. Turning the setting off does not delete saved journal entries.

Previews are stored locally and may contain private text even with recognized credentials redacted. The observer queues up to 2,048 completed turns while Chronicle is unavailable, then imports them into the local journal. Use the same Hermes profile for the observer and Usagi. If the installed plugin is older, replace its folder with this version and reload the Hermes gateway.

Conversation-owned quests do not currently show a character name. The observer identifies the Hermes session but has no reliable mapping to a Herdr terminal or tab, so it cannot safely use that terminal's assigned character.
