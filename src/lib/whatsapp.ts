/**
 * A wa.me link that opens WhatsApp with the message filled in and lets the
 * sender pick the chat. No number is involved: the owner chooses who gets it,
 * and nothing about the customer passes through ReviewDot.
 */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/** What an owner sends a customer after a visit. Asks for feedback, not for stars. */
export function feedbackInvite(placeName: string, scanUrl: string): string {
  return `Thank you for visiting ${placeName}! We'd love to hear how it went — it takes 30 seconds: ${scanUrl}`
}
