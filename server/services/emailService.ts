export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  reason?: string;
}

export class EmailService {
  isConfigured(): boolean {
    return Boolean(
      (process.env.SMTP_HOST || '').trim() &&
      (process.env.SMTP_USER || '').trim() &&
      (process.env.SMTP_PASS || '').trim() &&
      (process.env.EMAIL_FROM || '').trim()
    );
  }

  getStatus(): { configured: boolean; provider: string } {
    return {
      configured: this.isConfigured(),
      provider: this.isConfigured() ? 'smtp' : 'unconfigured',
    };
  }

  /**
   * Truthful email dispatch adapter.
   * Never pretends an email was sent when SMTP is not configured.
   */
  async sendTransactionalEmail(_params: {
    to: string;
    subject: string;
    text: string;
  }): Promise<EmailSendResult> {
    if (!this.isConfigured()) {
      return {
        sent: false,
        configured: false,
        reason:
          'Email service (SMTP) belum dikonfigurasi pada server. Tidak ada email yang dikirim.',
      };
    }

    // SMTP relay integration point (e.g. nodemailer) once SMTP credentials are provisioned
    return {
      sent: false,
      configured: true,
      reason: 'SMTP credentials detected; relay transport pending activation.',
    };
  }
}

export const emailService = new EmailService();
