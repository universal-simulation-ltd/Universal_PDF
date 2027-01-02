# What Universal PDF does with your file

You landed here from the word **Guaranteed**, so this page owes you something
better than a privacy policy. It is written to be checked: every claim below
names the file in this repository that makes it true, and you are welcome to
go and read it.

The short version: **your PDF is opened, drawn on and saved by your own
browser.** It is not uploaded to us to be rendered, and there is no copy of it
on our servers unless you pressed a button that says so.

---

## What happens when you open a PDF

You pick a file (or drop one on the page). The browser hands the app the bytes
of that file, and everything after that happens on your machine:

| Step | Where it happens | The code |
|---|---|---|
| Reading the file | your browser | [`src/stores/pdfStore.ts`](src/stores/pdfStore.ts) |
| Drawing the pages | your browser, via Mozilla's PDF.js | [`src/lib/pdfjs.ts`](src/lib/pdfjs.ts) |
| Your annotations, form filling and signatures | your browser | [`src/lib/export.ts`](src/lib/export.ts), [`src/lib/composeSignature.ts`](src/lib/composeSignature.ts) |
| Reading text out of a scan (OCR) | your browser, via Tesseract | [`src/lib/ocr.ts`](src/lib/ocr.ts) |
| Scanning a page with the camera (phone apps) | your phone, via its own document scanner — Apple's VisionKit on iOS, Google's ML Kit (part of Play services) on Android | [`ios/App/App/DocumentScanner.swift`](ios/App/App/DocumentScanner.swift), [`android/app/src/main/java/uk/co/unisim/pdf/DocumentScannerPlugin.java`](android/app/src/main/java/uk/co/unisim/pdf/DocumentScannerPlugin.java) |
| Straightening a photo of a page (Photo to PDF) | your browser | [`src/lib/scan.ts`](src/lib/scan.ts) |
| Saving the finished PDF | your browser's download | [`src/lib/saveDocument.ts`](src/lib/saveDocument.ts) |
| Sending it for signature: each "Sign here" box becomes a real PDF signature field, and the file goes out through your own share sheet, download or Save dialog | your device | [`src/components/Signature/SendForSignatureDialog.tsx`](src/components/Signature/SendForSignatureDialog.tsx), `addSignatureFields` in [`src/lib/export.ts`](src/lib/export.ts) |

**Recent files stay on your device.** The app remembers what you had open using
IndexedDB, which is storage inside your own browser — see
[`src/lib/recents.ts`](src/lib/recents.ts). On the website and the desktop app,
a file you work on while signed in is listed only while that account is signed
in, and the same goes for signatures you save and for signed copies waiting to
go back ([`src/lib/deviceOwner.ts`](src/lib/deviceOwner.ts)); what you did
signed out is listed for everybody who uses the browser. Clearing your browser
data deletes it all. Nobody else can read your recent files, including us.

---

## The one way a PDF *can* leave — a button you press, on the website or the desktop app

This is the part a privacy page usually leaves out, and it is the reason this
one exists.

### "Send for signature" sends nothing to us

Asking someone else to sign starts with **Send for signature**, on every
platform. It does not upload anything. Each "Sign here" box is written into the
PDF as a real signature field, and the file goes wherever *you* send it — your
phone's share sheet, a download, a Save dialog. The person you send it to can
sign it in Universal PDF, Adobe Acrobat or Reader, or Apple Preview, with no
account. We never see it.

### "Certified signature" (website and desktop app)

If you want proof of who signed and when, the **website** and the **desktop
app** offer a certified signature as an optional extra. That one does leave your device: the app emails
the signer a link (with the PDF attached on an open link) and keeps a copy so
the link works, and both of you get a certificate with an audit trail. It is
free, and it needs a Universal ID — for you, the sender, only; the signer
signs from the link with no account. A completed request and its record are
kept for 7 years. An owner or admin of the company (for a request with no
company, the person who sent it) can delete a completed request sooner, after
a warning: the signing record goes at once, the certificate link stops
working, and the signed copies are removed overnight.

**The iPhone, iPad and Android apps and the browser extension don't offer it
at all** — see `certifiedSignatureHere` in
[`src/lib/accounts.ts`](src/lib/accounts.ts).

- The code: [`src/lib/signRequestClient.ts`](src/lib/signRequestClient.ts),
  and the stored copy in [`src/lib/hostedStore.ts`](src/lib/hostedStore.ts)
- The dialog that asks you (website and desktop app): [`src/components/SendToSignDialog.tsx`](src/components/SendToSignDialog.tsx)
- Revoking a request that is not fully signed deletes the stored copy and any
  signed copy. A fully signed one is kept for 7 years, and only an owner or
  admin of the company (for a request with no company, the person who sent it)
  can delete it sooner.
- About the signer, the audit trail records when they opened and signed, their
  IP address, its country and their browser. The country comes from a
  short-lived token the signing page fetches from
  `opensource.unisim.co.uk/api/geo` (it names only the signer's own country)
  and hands to the server with each step — [`src/lib/geoToken.ts`](src/lib/geoToken.ts).

⚠️ **The stored copy is ordinary cloud storage, not end-to-end encryption.**
It is encrypted in transit and at rest, and access is restricted to your own
account and the person you sent it to, but we hold the keys — so this is a
promise about our conduct, not a mathematical guarantee.

**There is no online backup.** The old "Store with UNI·SIM" option was retired
on 2026-10-03. **Back up** now offers only local options: the copy your browser
already keeps (see *Recent files* above) and a backup file you download and
can import again on any device. Neither goes to our servers — see
[`src/components/HostedStoreDialog.tsx`](src/components/HostedStoreDialog.tsx)
and [`src/lib/pdfBackup.ts`](src/lib/pdfBackup.ts).

**Signing a PDF yourself doesn't send anything.** Drawing or typing a signature
and stamping it on a page is done entirely in your browser — that is what the
app does all day, and nothing goes anywhere.

---

## What the app talks to a server for, even when your PDF doesn't

Being honest about this matters, because if you open your browser's Network tab
you will see requests, and a privacy page that pretended otherwise would look
like a lie.

- **Signing in — on the website and in the desktop app, and only if you choose
  to.** A Universal ID gets you the suite's shared account and settings, the
  certified signature, and the main signature saved in your account. You can
  delete it from inside the app: **Delete my account** at the foot of Global Tuning,
  in the profile menu. That deletes it in every UNI·SIM app, not only this one.
  **The phone apps and the browser extension have no account features** (no certified signature, no main signature saved to an account). If the device is already signed in to UNI·SIM
  elsewhere, they recognise it: your suite-wide settings (colour scheme, language) come with you, what you pick in this app's Tune this app is kept with your account (so it follows you to your other devices), and on the phone the app's name becomes yours ("Bradley's PDFs"), using the name and email your Universal ID already holds. The phone apps offer no sign-in of their own and show nothing else about accounts; the extension's Tune this app offers a discreet Sign in. See `noAccounts` and `signInInTune` in
  [`src/main.tsx`](src/main.tsx) and [`src/lib/accounts.ts`](src/lib/accounts.ts).
- **"You opened the app".** When you are signed in (on the website or in the
  desktop app), the app records one event saying the app was opened, so your
  account's activity page is accurate. It does not include anything about your file — not its name,
  not its size. The phone apps and the extension never send it, even when
  they recognise a session the device already holds. See `UsageTracker` in
  `@unisim/sdk` and [`src/main.tsx`](src/main.tsx).
- **An anonymous daily open count.** Once a day, the first time you open the
  app (after your first click or key press), it adds one to that day's total
  for this app. It sends the app's name and the kind of platform ("web") and
  nothing else: no identifier, no account even if you are signed in, and
  nothing about what you are working on. A "counted today" mark stays in your
  browser and is never sent. The totals identify nobody and are kept
  indefinitely. See `countDailyOpen` in `presence.ts` in `@unisim/sdk`.
  **Only the website sends this.** The iPhone, iPad and Android apps don't (the
  App Store and Google Play already count how many people have the app), and
  neither do the desktop app or the browser extension. See `openCount` in
  [`src/main.tsx`](src/main.tsx). (This replaced the old "this app is in use"
  signal, a random install ID sent every 45 seconds, which `@unisim/sdk`
  0.187.0 retired: no install ID is sent or kept any more.)
- **Signing on your phone.** If you choose to draw your signature on your
  phone (the QR code in the signature pad), the drawing travels from the phone
  to the app as a short-lived message through our server. It is not stored, and
  the app accepts it only with the PIN it shows you. No account is involved.
  See [`src/lib/mobileSign.ts`](src/lib/mobileSign.ts). The phone apps don't
  offer this: you are already holding a phone, so you draw on it.
  If the person signing uses the **UNI·SIM Hub phone app** instead of the
  browser, and is logged into a Universal ID whose email is confirmed, the Hub
  app records on our server that this account sent this signature image (a
  fingerprint of it, never the image, and a fingerprint of the one-time code),
  and sends that record's id along with the image. This app then looks the id
  up, sending nothing but the id, and only if the record matches the code and
  the image it actually received shows "Signed by <their email> via Universal
  ID" with a link to check it. It is kept in memory beside that signature only,
  not saved. The Hub app's own privacy notice covers the record; the code here
  is [`src/lib/phoneAttest.ts`](src/lib/phoneAttest.ts).
- **Reading a scan (OCR): the language model, once.** On the website, in the
  desktop app and in the browser extension, the first time you read a scan in
  a language, the app downloads that language's model (0.7–3 MB of data) from
  jsDelivr, a public file server, and keeps it. jsDelivr sees the request (your
  IP address and which language), never your document. **The iPhone, iPad and
  Android apps download nothing:** every model ships inside the app. See
  `langPath` in [`src/lib/ocr.ts`](src/lib/ocr.ts).
- **Google's scanner diagnostics (Android only, only when you scan).** The
  Scan button on Android uses Google's ML Kit document scanner, which comes
  with Google Play services. Your scanned pages stay on your phone, but Google
  says its ML Kit libraries send Google some diagnostics when they are used:
  the phone's make, model and Android version, the app's name and version,
  how long the scan took, error codes, and a random per-installation ID. It
  goes to Google, not to us, encrypted, and Google says it does not pass it
  on. See [Google's ML Kit data disclosure](https://developers.google.com/ml-kit/android-data-disclosure).
  The iPhone and iPad scanner is Apple's VisionKit and sends nothing.
- **"Tell me when the desktop app is ready" — the website only, and only if
  you type your email address.** Under the download marks, the website offers
  an optional sign-up for the finished desktop app (today's download is an
  early release). Pressing **Notify me** sends one request with three things:
  the list (`pdf-desktop`), the address you typed and the language the app is
  in (so the email comes in it). That is all that is kept — no IP address, no
  browser details, no cookie; if you happen to be signed in, the list notes
  your account too. You get one email when the desktop app is ready, and the
  address is deleted as it is sent, or 24 months after you signed up if it is
  never ready. It is the suite's one launch list (the same one as the "In
  development" flag on other apps' sites). The desktop app, the phone apps and
  the browser extension don't show it. See
  [`src/lib/appInterest.ts`](src/lib/appInterest.ts) and `DesktopNotify` in
  [`src/components/Landing/DownloadRow.tsx`](src/components/Landing/DownloadRow.tsx).
- **The changelog and update notice**, which is just fetching a list of
  releases.

**The iPhone, iPad and Android apps work fully offline.** No account needed, no
open count, and every OCR model on board: nothing in them needs a connection.
(Only if the phone is already signed in to UNI·SIM through another of our apps
do they talk to your account, for your name and your Tune this app settings.)
Only links you choose to follow (help guides, this page) open the web.

**There is no third-party analytics, no tracking pixel, and no advertising
script.** You can check that without reading any code: view the page source of
[the live app](https://opensource.unisim.co.uk/pdf/) and look at what it loads.
Everything comes from our own domain.

---

## How to prove it to yourself in about a minute

1. Open the app, then open your browser's developer tools (F12) on the
   **Network** tab.
2. Drop a PDF on the page and use it — annotate, fill a form, export.
3. Watch the list. Your file is never in it.

Or, more conclusively: **turn off your Wi-Fi and use the app anyway.** It keeps
working, because the work was never happening anywhere else.

---

## If you find this page is wrong

That is worth more to us than it costs. Open an issue on
[the repository](https://github.com/universal-simulation-ltd/Universal_PDF/issues).
A claim nobody can correct isn't a guarantee either.
