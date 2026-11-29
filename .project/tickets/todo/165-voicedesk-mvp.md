# 165 — VoiceDesk MVP (`examples/voicedesk`)

**Status:** todo

## Goal

Ship **VoiceDesk**, custom voice AI agents MVP: configure agent (prompt, voice, tool stubs) → browser test call → transcript + optional HITL tool approval.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §9 VoiceDesk.

## Depends on

- Ticket **71** / **121** (tenancy)
- Tickets **108** / **109** (AI) + secrets for STT/TTS/telephony BYOK
- Ticket **80** (worker) — preferred for realtime/runtime process
- Ticket **74** (HITL/events)
- Epic **154** — `voicedesk.*` permissions
- Batch 2 start order: **9th**

## Delivery type

CX/ops product: multi-org; each company is an org.

## Done when

- [ ] `examples/voicedesk` + `voice-agents` config UI + `services/voice-runtime`
- [ ] Browser WebRTC or recorded test-call path with transcript stored
- [ ] At least two stub tools (lookup, book) with HITL or auto stub
- [ ] Seed: “appointment reschedule” agent
- [ ] README + deploy notes (call out Twilio phone as V1)

## Notes

- Inbound PSTN numbers are V1; MVP may be browser-only.
- Do not start until the user explicitly asks to build.
