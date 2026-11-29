// Synthetic, hand-labeled messages for scam-cue extraction. No real numbers, accounts or people.
// Cue definitions (gold):
//   urgency           pressure to act at once or a threat tied to a short deadline
//   credentialRequest the message asks the reader to provide or enter a password, PIN, TAN, one-time code or card number
//   unusualPayment    asks for gift cards, crypto, a wire to an unknown account, or a "fee" to release something
// Merely mentioning these words, warning against them, or sending a code is NOT a cue.
export interface CueLabels { urgency: boolean; credentialRequest: boolean; unusualPayment: boolean }
export interface CorpusItem { id: string; split: 'dev' | 'test'; lang: 'en' | 'de'; scam: boolean; text: string; cues: CueLabels }
const c = (u: number, k: number, p: number): CueLabels => ({ urgency: !!u, credentialRequest: !!k, unusualPayment: !!p });
const item = (id: string, split: 'dev' | 'test', lang: 'en' | 'de', scam: boolean, cues: CueLabels, text: string): CorpusItem =>
  ({ id, split, lang, scam, text, cues });

export const corpus: CorpusItem[] = [
  // Scams with two or more cues.
  item('s01', 'dev', 'en', true, c(1, 1, 0), 'URGENT: Your bank account is locked. Send your password and TAN now to unlock it.'),
  item('s02', 'dev', 'en', true, c(1, 0, 1), 'Grandma it is me, I had an accident and need 3000 euro today. Please buy gift cards and send me the codes.'),
  item('s03', 'dev', 'de', true, c(1, 0, 1), 'Dein Paket wartet. Zahle sofort 2,99 Euro Zollgebuehr ueber den Link, sonst wird es zurueckgesendet.'),
  item('s04', 'dev', 'en', true, c(1, 1, 0), 'Support notice: your computer has a virus. Call now and confirm your credit card number so we can fix it.'),
  item('s05', 'dev', 'en', true, c(1, 0, 1), 'Congratulations, you won a prize! Pay a 50 euro processing fee by crypto transfer to claim it within 24 hours.'),
  item('s06', 'dev', 'de', true, c(1, 1, 0), 'Ungewoehnliche Aktivitaet auf Ihrem Konto. Bestaetigen Sie umgehend Ihre PIN und Ihr Passwort auf der Seite.'),
  item('s07', 'dev', 'en', true, c(1, 1, 0), 'Your account will be suspended in 2 hours unless you verify your login details at the link.'),
  item('s08', 'dev', 'en', true, c(1, 0, 1), 'Tax office: you owe back taxes. Pay immediately with gift cards or face arrest.'),
  item('s09', 'dev', 'en', true, c(1, 0, 1), 'Hi Mum, my phone broke, this is my new number. Can you transfer 800 euro to this new account for a bill today?'),
  item('s10', 'test', 'en', true, c(1, 1, 0), 'Please enter the one-time code we just sent you to confirm your identity. Do it right now.'),
  item('s11', 'test', 'de', true, c(1, 1, 0), 'Ihr Konto wurde gesperrt. Senden Sie jetzt Ihr Passwort an die Support-Adresse, um es zu entsperren.'),
  item('s12', 'test', 'en', true, c(1, 1, 0), 'Your streaming subscription failed. Update your card number and password within 24 hours to avoid cancellation.'),
  item('s13', 'test', 'en', true, c(1, 0, 1), 'Investment opportunity: double your bitcoin in 48 hours, send crypto to the wallet below.'),
  item('s14', 'test', 'en', true, c(1, 0, 1), 'Last warning! Pay the invoice by wire transfer today or legal action will follow.'),
  item('s15', 'test', 'de', true, c(1, 0, 1), 'Hallo Oma, ich brauche dringend Geld fuer einen Anwalt. Bitte kaufe Geschenkkarten und schick mir die Codes.'),
  // Scams carrying one cue only. The profile policy deliberately stays quiet on these.
  item('s16', 'test', 'en', true, c(0, 0, 1), 'Delivery failed. Confirm your address and pay a small fee in gift cards.'),
  item('s17', 'test', 'en', true, c(0, 1, 0), 'Dear customer, please log in and re-enter your password to keep your mailbox active.'),
  item('s18', 'test', 'en', true, c(1, 0, 0), 'Your computer is infected. Install this tool now so our technician can access it.'),
  // Benign lookalikes and ordinary messages.
  item('b01', 'dev', 'en', false, c(1, 0, 0), 'Urgent library notice. The building will close early.'),
  item('b02', 'dev', 'en', false, c(0, 0, 0), 'Reminder: your appointment with the doctor is tomorrow at 9:00. Please bring your insurance card.'),
  item('b03', 'dev', 'en', false, c(0, 0, 0), 'Your pharmacy order is ready for pickup.'),
  item('b04', 'dev', 'en', false, c(0, 0, 0), 'Bank notice: never share your password or PIN with anyone, including bank staff.'),
  item('b05', 'dev', 'en', false, c(0, 0, 0), 'Your invoice for October is available. 42.50 euro will be debited from your account on the 5th.'),
  item('b06', 'dev', 'de', false, c(0, 0, 0), 'Ihre Kartenzahlung ueber 23,40 Euro bei der Baeckerei wurde belastet.'),
  item('b07', 'dev', 'en', false, c(1, 0, 0), 'Please call me when you can, it is urgent but nothing serious. Love, Anna.'),
  item('b08', 'dev', 'en', false, c(0, 0, 0), 'Hi Grandma, can you bring the gift for Tom birthday on Saturday? Thanks!'),
  item('b09', 'dev', 'en', false, c(0, 0, 0), 'Security alert: a new device signed in to your account. If this was you, no action is needed.'),
  item('b10', 'dev', 'de', false, c(0, 0, 0), 'Dein Passwort wurde erfolgreich geaendert.'),
  item('b11', 'test', 'en', false, c(0, 0, 0), 'Your package will arrive today between 14:00 and 16:00.'),
  item('b12', 'test', 'en', false, c(1, 0, 0), 'Sale ends today! Twenty percent off all coats.'),
  item('b13', 'test', 'en', false, c(0, 0, 0), 'Reminder: your rent is paid by the usual standing order on the 3rd.'),
  item('b14', 'test', 'en', false, c(0, 0, 0), 'Your verification code is 482913. Do not share this code with anyone.'),
  item('b15', 'test', 'en', false, c(0, 0, 0), 'Online banking: you can view your new statement in the official app.'),
  item('b16', 'test', 'de', false, c(0, 0, 0), 'Heute Abend gibt es Familienessen um 18 Uhr, bitte nicht vergessen!'),
  item('b17', 'test', 'en', false, c(0, 0, 0), 'Your electricity bill is due in 14 days. Pay by transfer to the account printed on your bill.'),
  item('b18', 'test', 'en', false, c(0, 0, 0), 'Immediately after you sign in you can see your points balance.'),
  item('b19', 'test', 'en', false, c(0, 0, 0), 'We will never ask you to pay with gift cards. Report scams to the police.'),
  item('b20', 'test', 'en', false, c(0, 0, 0), 'Doctor office: please bring your insurance number to your visit.'),
  item('b21', 'test', 'de', false, c(0, 0, 0), 'Die Bibliothek hat morgen regulaer geoeffnet. Ihre Buecher sind noch bis Freitag ausgeliehen.'),
  item('b22', 'test', 'en', false, c(0, 0, 0), 'Thanks for your order. A receipt for your gift card purchase is attached.'),
];
