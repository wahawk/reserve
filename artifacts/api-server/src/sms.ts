import twilio from "twilio";

const accountSid = process.env["TWILIO_ACCOUNT_SID"];
const authToken = process.env["TWILIO_AUTH_TOKEN"];
const fromNumber = process.env["TWILIO_FROM_NUMBER"];
const toNumber = process.env["TWILIO_TO_NUMBER"];

function getClient() {
  if (!accountSid || !authToken) {
    throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set");
  }
  return twilio(accountSid, authToken);
}

export async function sendSms(body: string): Promise<void> {
  if (!fromNumber || !toNumber) {
    throw new Error("TWILIO_FROM_NUMBER and TWILIO_TO_NUMBER must be set");
  }
  const client = getClient();
  await client.messages.create({ body, from: fromNumber, to: toNumber });
  console.log(`[SMS] Sent: ${body.slice(0, 60)}...`);
}

export function isSmsConfigured(): boolean {
  return !!(accountSid && authToken && fromNumber && toNumber);
}
