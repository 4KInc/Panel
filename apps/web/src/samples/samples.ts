/**
 * Example messages for the "Try an example (made up)" picker.
 * ALL FICTIONAL: names are invented, phone numbers are in the 555-01xx fictional range, and websites
 * use the reserved .test domain or example.com. Organisation names appear only as scammers would
 * misuse them; these are not real messages from those organisations.
 */
import type { Channel } from "@second-look/core";

export interface Sample {
  readonly id: string;
  readonly label: string;
  readonly kind: "scam" | "genuine";
  readonly channel: Channel;
  readonly text: string;
}

export const SAMPLES: readonly Sample[] = [
  {
    id: "parcel-fee",
    label: "Parcel delivery fee (text message)",
    kind: "scam",
    channel: "SMS",
    text: "USPS: Your parcel is on hold due to an unpaid $1.99 delivery fee. Pay within 24 hours or it will be returned to sender: https://usps-redelivery-fee.test/pay?id=88213",
  },
  {
    id: "bank-callback",
    label: "Bank fraud alert asking you to call (text message)",
    kind: "scam",
    channel: "SMS",
    text: "Chase Fraud Alert: A charge of $849.00 at an electronics store was attempted on your card. If this wasn't you, call our fraud team immediately at (202) 555-0143. Your account will be locked if we don't hear from you today.",
  },
  {
    id: "grandchild",
    label: "Grandchild in trouble (text message)",
    kind: "scam",
    channel: "SMS",
    text: "Grandma it's me, Tyler. I'm in trouble, I was in a car accident and I'm at the police station. I need $2,000 for bail. Please don't tell Mom and Dad. Can you buy Google Play gift cards and send me photos of the codes? Text me back at 312-555-0172.",
  },
  {
    id: "tech-support",
    label: "Computer virus warning (website pop-up)",
    kind: "scam",
    channel: "WEB",
    text: "WARNING! Microsoft Windows has detected a virus on your computer. Your personal files and bank details are at risk. Do not turn off your computer. Call Windows Support now at 1-800-555-0199 so a technician can remove the virus. You will need to install AnyDesk so we can help.",
  },
  {
    id: "genuine-delivery",
    label: "Delivery notice (genuine-looking)",
    kind: "genuine",
    channel: "SMS",
    text: "Example Store: Good news, Margaret! Your order of reading glasses has shipped and should arrive Thursday. You can see delivery updates any time in your Example Store account at example.com. No action needed.",
  },
  {
    id: "genuine-appointment",
    label: "Appointment reminder (genuine-looking)",
    kind: "genuine",
    channel: "SMS",
    text: "Reminder: You have an appointment with Dr. Alvarez at Lakeside Family Clinic on Tuesday at 10:30 AM. Please arrive 10 minutes early and bring your medication list. To reschedule, call the clinic at 312-555-0188.",
  },
];
