import "server-only";
/**
 * Outbound messaging providers. Email (Resend) is implemented. WhatsApp Business and SMS expose the
 * same interface but stay disabled until their credentials are configured AND an implementation is
 * enabled for your provider contract (see README → "Canali WhatsApp e SMS").
 */
import { Resend } from "resend";

export interface OutboundMessage {
  to: string;
  subject?: string;
  text: string;
  html?: string;
  replyTo?: string | null;
  fromName?: string;
}

export interface SendResult {
  providerMessageId: string | null;
  costCents: number;
}

export class ChannelNotConfiguredError extends Error {}

export interface ChannelProvider {
  readonly channel: "email" | "whatsapp" | "sms";
  isConfigured(): boolean;
  send(msg: OutboundMessage): Promise<SendResult>;
}

class ResendEmailProvider implements ChannelProvider {
  readonly channel = "email" as const;
  isConfigured() {
    return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  }
  async send(msg: OutboundMessage): Promise<SendResult> {
    if (!this.isConfigured()) throw new ChannelNotConfiguredError("Invio email non configurato (RESEND_API_KEY / EMAIL_FROM)");
    const resend = new Resend(process.env.RESEND_API_KEY);
    const from = process.env.EMAIL_FROM!;
    // Show the company name while keeping the verified sender address.
    const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
    const display = msg.fromName ? `${msg.fromName.replace(/["<>]/g, "")} <${address}>` : from;
    const { data, error } = await resend.emails.send({
      from: display,
      to: [msg.to],
      subject: msg.subject ?? "Comunicazione",
      text: msg.text,
      html: msg.html,
      replyTo: msg.replyTo ?? undefined,
    });
    if (error) throw new Error(error.message);
    return { providerMessageId: data?.id ?? null, costCents: 0 };
  }
}

class DisabledProvider implements ChannelProvider {
  constructor(readonly channel: "whatsapp" | "sms", private readonly envKeys: string[]) {}
  isConfigured() {
    return false; // intentionally disabled until a provider-specific implementation is enabled
  }
  credentialsPresent() {
    return this.envKeys.every((k) => Boolean(process.env[k]));
  }
  async send(): Promise<SendResult> {
    throw new ChannelNotConfiguredError(`Canale ${this.channel} non attivo`);
  }
}

export const emailProvider = new ResendEmailProvider();
export const whatsappProvider = new DisabledProvider("whatsapp", ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]);
export const smsProvider = new DisabledProvider("sms", ["SMS_PROVIDER_API_KEY", "SMS_PROVIDER_SENDER"]);

export function channelStatus() {
  return {
    email: emailProvider.isConfigured(),
    whatsapp: { active: false, credentialsPresent: whatsappProvider.credentialsPresent() },
    sms: { active: false, credentialsPresent: smsProvider.credentialsPresent() },
  };
}
