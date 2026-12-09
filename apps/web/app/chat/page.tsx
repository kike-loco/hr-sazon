"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { NuriaMark } from "@/components/presence";
import { Stage, useStaged } from "@/components/stage";
import type { StoredMessage } from "@sazon/screening";
import { sileo } from "sileo";

function messageId(message: StoredMessage) {
  return `${message.role}:${message.at}:${message.revoked ? "revoked" : "kept"}:${message.body}`;
}

export default function ChatPage() {
  const t = useTranslations("candidateChat");
  const tCommon = useTranslations("common");
  const idRef = useRef<string | undefined>(undefined);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [started, setStarted] = useState(false);
  const rows = useStaged(messages, messageId);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("message") as HTMLInputElement;
    const message = input.value;
    input.value = "";
    setStarted(true);
    setMessages((current) => [...current, { role: "user", body: message, at: new Date().toISOString() }]);
    setTyping(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, candidateId: idRef.current }),
      });
      if (!response.ok) throw new Error("chat");
      const body = (await response.json()) as { candidateId: string; messages: StoredMessage[] };
      idRef.current = body.candidateId;
      const instant = new URLSearchParams(window.location.search).get("instant") === "1";
      const fresh = body.messages.filter((item) => item.role === "assistant").slice(-2);
      const revoked = fresh.find((item) => item.revoked);
      const kept = fresh.find((item) => !item.revoked);
      if (!instant && revoked && kept) {
        setMessages((current) => [...current, revoked]);
        window.setTimeout(() => {
          setMessages((current) => current.filter((item) => item !== revoked).concat(kept));
          setTyping(false);
        }, 400);
        return;
      }
      if (!instant) {
        window.setTimeout(() => {
          setTyping(false);
          setMessages(body.messages);
        }, 350);
        return;
      }
      setTyping(false);
      setMessages(body.messages);
    } catch {
      setTyping(false);
      sileo.error({ title: t("sendError") });
    }
  }

  return (
    <section className="chat-shell" data-page="candidate-chat">
      <div className="nuria">
        <NuriaMark thinking={typing} />
        <div>
          <h1 data-page-title="candidate-chat">{t("title")}</h1>
          <p className="lede">{t("lede")}</p>
        </div>
      </div>
      <p className="live" role="status">{typing ? t("typing") : ""}</p>
      <div className="thread" aria-live="polite">
        <Stage show={!started && messages.length === 0}>
          <p className="empty">{t("empty")}</p>
        </Stage>
        {rows.map((row) => (
          <Stage
            key={row.id}
            show={row.show}
            className={`bubble ${row.item.role}${row.item.revoked ? " revoked" : ""}`}
          >
            {row.item.body}
          </Stage>
        ))}
        <Stage show={typing} className="bubble assistant skeleton">
          <span aria-busy="true" aria-hidden="true">
            <NuriaMark thinking />
          </span>
        </Stage>
      </div>
      <form className="composer" aria-busy={typing} onSubmit={send}>
        <input
          name="message"
          aria-label={t("message")}
          data-field="message"
          autoComplete="off"
          required
          placeholder={t("placeholder")}
        />
        <button className="primary" type="submit" data-action="send" disabled={typing}>
          {tCommon("send")}
        </button>
      </form>
    </section>
  );
}
