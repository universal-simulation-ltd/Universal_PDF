import type { Article } from './types'

const articles: Article[] = [
  {
    id: 'what-is-a-pdf',
    title: 'What actually is a PDF?',
    summary: 'Where the format came from, and why it looks the same everywhere.',
    group: 'The basics',
    body: `PDF stands for Portable Document Format. Adobe introduced it in 1993 to solve a simple problem: a document that looked right on one computer often looked wrong on another, because the other computer had different fonts, a different printer or a different version of the software.

A PDF fixes the page. Rather than saying "here is a paragraph, lay it out as best you can", it says, in effect, "draw these letters, in this font, at exactly these positions on a page of exactly this size". That is why a PDF looks the same on a phone, a laptop or a print shop's machine.

## Who owns it

Nobody, any more. Adobe published the specification early on, and in 2008 PDF became an open international standard, ISO 32000. The current version, PDF 2.0, followed in 2017. Anyone may write software that reads or creates PDFs, which is why so many apps can.

## What a PDF can hold

- Text, with the fonts needed to draw it
- Pictures, including whole scanned pages
- Drawings and shapes
- Fillable form fields
- Links, bookmarks and comments
- Information about the document itself, such as its title and author
- A password lock, if someone added one

## Some kinds of PDF you might hear about

**PDF/A** is a stricter version meant for long-term archiving, standardised as ISO 19005. It requires everything needed to display the document, such as fonts, to be inside the file, and it does not allow encryption, so the document can still be opened decades from now.

**Fillable forms** contain fields you can type into. Most use a system that is part of the PDF standard itself. A minority use an older design called XFA, which was later removed from the standard and which many apps, this one included, can only partly support.

## The trade-off

The same thing that makes a PDF reliable makes it awkward to change. It was designed to be a finished page, not a draft. The next article explains why.`,
  },
  {
    id: 'inside-a-pdf',
    title: 'Why are PDFs so hard to edit?',
    summary: 'Text versus scanned pictures, embedded fonts, and the information hidden in a file.',
    group: 'The basics',
    body: `If you have ever tried to change a word in a PDF and found the rest of the line would not move to make room, you have met the way PDFs are built.

## Text is placed, not flowed

A word processor stores paragraphs and works out where the lines break each time you edit. A PDF usually stores the result: small runs of letters, each pinned to an exact position. There is often nothing in the file that says "these lines are one paragraph" or "this is a table". Change one word and nothing knows how to reflow what comes after it.

## Fonts are often incomplete

To look the same everywhere, a PDF usually carries its fonts inside it. To keep files small, it often carries only the letters the document actually uses. So even if you could add new text in the original font, the letter you need may simply not be in the file.

## Some PDFs have no text at all

A scanned document is a PDF containing a photograph of each page. It looks like text, but to a computer it is a picture: you cannot search it, select it or copy from it.

Universal PDF can fix that with **Make searchable (OCR)**. It reads the words in the picture and lays an invisible layer of text over the page, in the same positions. The page still looks exactly as it did, but you can now search it and select from it. Recognition is never perfect, so check anything that matters.

## Files carry information about themselves

Most PDFs include details such as a title, an author, the software that created the file and when it was made or changed. These are not shown on the page, but anyone who opens the document properties can see them. Universal PDF lets you view them, and when you export you can choose to keep or remove them.

## So how does anyone edit a PDF?

Mostly by adding things on top rather than rewriting what is underneath: text boxes, highlights, drawings, signatures and filled-in form fields. That is how Universal PDF works. Your additions stay separate and editable while you work, and are merged into the pages when you save.`,
  },
  {
    id: 'flattening-and-redaction',
    title: 'What does "flattening" mean?',
    summary: 'Merging your changes into the page, and why a black box is not always a redaction.',
    group: 'The basics',
    body: `"Flattening" means merging something into the page so it can no longer be separated or changed as an individual item. There are a few kinds, and it helps to know which is which.

## Flattening your additions

While you work in Universal PDF, your text, highlights, drawings and signatures are separate items you can move or delete. When you download the finished PDF, they are drawn permanently into the pages, and filled-in form fields become ordinary text. Anyone opening the downloaded file sees them as part of the document, in any PDF app.

Your open document is not changed by this. You can keep editing and download again.

## Flattening pages into pictures

In the advanced export options you can go further and turn every page into a picture. Nobody can then select, copy, search or edit the text, which can be useful for a document you have signed. The downside is that the text is no longer text: it cannot be searched, and screen readers cannot read it aloud. The copy you download is flattened; your open document keeps its text.

## Why a black box is not a redaction

A common and serious mistake is to hide sensitive text by drawing a black rectangle over it. The text is still in the file underneath. Anyone can often select it, copy it, or remove the rectangle.

Universal PDF's redaction tool works differently. When you save, export or send a document containing redactions, each affected page is turned into a picture with the black boxes burned in, and the page is rebuilt from that picture. The text that was under the boxes is removed from the saved copy for good. Because this cannot be undone, the app asks you to confirm before it happens.

A few practical points:

- Redaction only removes what the box covers, so check the edges of each box.
- Information about the document, such as its title and author, is separate from the pages. Check it too before sharing a redacted document.
- Keep your unredacted original somewhere safe if you still need it.`,
  },
  {
    id: 'where-the-work-happens',
    title: 'Where the work happens',
    summary: 'What Universal PDF does on your device, and the few things that go online.',
    group: 'How it works',
    body: `Almost everything Universal PDF does happens on your own device. Your PDF is not uploaded to be opened, drawn or saved.

## On your device

- **Opening and showing pages.** The app reads the file and draws each page on your device, using Mozilla's open-source PDF.js.
- **Editing, filling forms and signing.** Your additions, and the finished file you download, are built on your device.
- **Making scans searchable (OCR).** The recognition itself runs on your device. The first time you use it, the app downloads the recognition engine and its language data, which the app then keeps so it does not need to fetch them again.
- **Converting Word and OpenDocument files.** A .docx or .odt file is turned into a PDF on your device. The result is re-typeset, so it will not match the original's layout exactly.
- **Password locking and unlocking.** Done on your device. Your password is never sent anywhere.

You can test this yourself: once the app has loaded, turn off your internet connection and carry on working.

## What the app remembers on this device

Recently opened files are kept in your browser's own storage on this device, so a refresh brings them back. Signatures and stamps you save are kept there too. Clearing your browser's data for the site removes them. They are not sent to us.

## Keeping a copy

The **Back up** option offers two levels, both on your side:

1. **Save to browser.** Automatic, and only on this device.
2. **Save to desktop.** Downloads one backup file containing the original PDF and your edits, still editable. Import it later, on any device, to carry on where you left off. The file is not encrypted, so look after it as you would the PDF itself.

## Signing on your phone

If you choose to draw your signature on your phone, the drawing travels from your phone to the app through our server as a short-lived message. It is not saved there. The app only accepts it if the PIN it shows you is entered on the phone.

## What the app sends even when your PDF stays put

On the website and in the desktop app you can sign in with a Universal ID, and while you are signed in, the app records that it was opened, for your account’s activity page. The phone apps and the browser extension have no sign-in at all. On the website, the first time you open the app each day, it also adds one to an anonymous count of daily opens, sent after your first click or key press. That count holds only the app's name and the kind of platform (on the website, "web"): no identifier, no account and nothing about what you do. A "counted today" mark stays on your device and is never sent. The phone and desktop apps and the browser extension do not send it. Nothing the app sends includes anything about your files. There is no advertising or third-party tracking.

Universal PDF never asks you to sign in to use it. If you are signed in, for example to another UNI·SIM app in the same browser, the name at the top shows it, such as “Bradley’s PDFs”, and your account and **Sign out** are in **Tune this app**. Signing out there signs you out of every UNI·SIM app in that browser.

On the website, under the download marks, you can also ask to be told when the desktop app is ready. Only if you type your email address there is it sent to us, and it is the only thing kept: you get one email when the desktop app is ready, and the address is deleted within 30 days of that, or after 24 months if the app is not ready by then.`,
  },
  {
    id: 'signing-a-pdf',
    title: 'Signing a PDF yourself',
    summary: 'What a signature placed in the app is, and what it is not.',
    group: 'How it works',
    body: `You can sign a PDF by drawing your signature with a mouse, trackpad or finger, by drawing it on your phone, or by importing a picture of your signature. You can save signatures and stamps to reuse, and add your name and the date beneath them. You don’t need an account for any of it.

When you place a signature, it is an image positioned on the page. When you download the PDF, that image is merged into the page like any other addition. All of this happens on your device.

## Signature boxes

If you are preparing a document for someone else, you can place a "Sign here" box on the page, with Name and Date fields under it for them to fill in, and a "Please sign here" label above it. You can also set a box to require a signature drawn by hand rather than an uploaded image. Drawing on a phone still counts as drawn by hand.

When you save or share the PDF, each box you have not signed goes in as a real signature field, the kind other PDF apps understand. The person you send it to can sign it in Universal PDF, Adobe Acrobat or Reader, or Apple Preview. When Universal PDF opens a PDF with an empty signature field, from us or from another app, it shows it as a box you can tap to sign. See "Sending a PDF for signature".

## What this kind of signature is

It is what is usually called an **electronic signature**: a mark on a document showing that a person intended to sign it. Many countries treat electronic signatures as valid for a wide range of everyday agreements, and many organisations accept them.

## What it is not

It is not a **digital signature** in the technical sense. A digital signature uses a certificate, often issued by a trusted authority, to seal the file cryptographically, so that any later change can be detected by the PDF app. Universal PDF does not add that kind of seal to a file you sign yourself.

That matters because a picture of a signature on a PDF does not, by itself, prove who put it there, or that the document has not been changed since. If you need a record of who signed and when, use a **certified signature** on the Universal PDF website or in the desktop app, which keeps a server-side activity log and a fingerprint of each signed version. The next articles explain how.

## A note on the law

This is not legal advice. Whether an electronic signature is acceptable depends on where you are, what the document is and what the other party will accept. Some documents, such as certain property transactions, wills or documents that must be witnessed, often have stricter rules. If a document is important, check what is required before relying on any electronic signature.`,
  },
  {
    id: 'send-to-sign',
    title: 'Sending a PDF for signature',
    summary: 'Just share the file, or get a certified signature on the website or in the desktop app.',
    group: 'How it works',
    body: `There are two ways to ask someone else to sign a PDF. The plain way works everywhere, needs no account and uploads nothing. The certified way, on the website and in the desktop app, adds a record of who signed and when.

## Send for signature

1. **Mark where to sign.** Open **Sign**, choose **Request**, and place a "Sign here" box wherever a signature should go. Switch on **Request name and date** first for Name and Date fields under the box, or **“Please sign here” label** for a label above it.
2. **Sign your own part, if you are signing too.** Tap your box and sign it before you send.
3. **Send it.** Choose **Send for signature**. On a phone the share sheet opens, so you can send the PDF by message, by email or through any app. On a computer the PDF is saved or downloaded, and your browser may offer to share it as well.

Each box you left unsigned goes in as a real signature field. The person who gets the file can sign it in Universal PDF, in Adobe Acrobat or Reader, or in Apple Preview or Files, and send it back the same way. They don’t need an account, and nothing passes through us.

## Certified signature (website and desktop app)

If you need proof of who signed and when, the Universal PDF website and the desktop app offer a certified signature. You need a free Universal ID; the person signing does not. Your PDF is stored online, the signer gets a link, and both of you get a certificate with an activity log. The phone apps don’t offer it.

1. **Mark where to sign**, as above.
2. **Choose Send for signature, then Certified signature.**
3. **Choose who can open it.** Either anyone with the link, or only the person you address it to. See "How secure is a certified signature?" for what that choice changes.
4. **Send it.** Copy the link and send it yourself, or enter their email address and we email it for you. On an open link the email includes the PDF as an attachment. On a protected link it does not, because the attachment would bypass the protection.

## Two signers, either order

A certified request has two signers: you and the person you sent it to. Each of you gets your own link, and you can sign in either order. Whoever signs second works on the copy that already carries the first signature. When both of you have signed, the request is complete and both of you receive an email with a link to the certificate.

## The certificate

Every certified request has a certificate page. It shows the document, who each signer was by email address, whether each has signed, and the activity log: when the document was opened, what was added, which country the request came from, and a fingerprint of the document at each step. You can download the final signed PDF from it while the stored copy exists. A completed request is kept for 7 years. An owner or admin of the company (for a request with no company, the person who sent it) can delete a completed request sooner; its signed copies are then removed overnight.

## Limits

Signing links expire after 30 days. Stored files can be up to 50 MB, and a file emailed as an attachment must be under 30 MB.`,
  },
  {
    id: 'page-scrolling',
    title: 'Pages down the screen or side by side',
    summary: 'The Page scrolling setting: one page under another, or the pages in a row.',
    group: 'How it works',
    body: `Universal PDF lays a document's pages out side by side in a row, on a computer and on a phone alike, and you move from one page to the next sideways, as you would turn the pages of a book: swipe on a phone, or scroll with the mouse wheel or trackpad on a computer. If you would rather scroll down through them, you can put them one under another instead.

## Changing it

1. Open the menu at the top right (while a document is open it reads **Actions**), and choose **Tune this app**.
2. Under **Page scrolling**, choose **Vertical** for one page under another, or **Horizontal** for pages side by side.

You can change it on the home screen, before you open anything, or with a document already open. An open document changes straight away and stays on the page you were reading.

## Reading in a row

- **Opening a document** fits the page to the height of the window, so the whole page is on screen and there is nothing to scroll up and down. The first page sits in the middle of the screen.
- **A mouse wheel** moves along the row: turn it down for the next page and up to go back. If you have zoomed in so that a page is taller than the window, the wheel first scrolls down that page, then carries on to the next one.
- **A trackpad** moves along the row with a sideways swipe, as it does anywhere else.
- **Going to a page**, from the **Pages** list or from a link inside the document, brings that page to the middle of the screen.

If you switch to Horizontal with a document already open, it keeps its current zoom. The fit to the window's height happens when a document is opened.

## Where the choice is kept

The setting is kept in your browser's storage on this device. If you are signed in, it is also saved to your account, so your other devices follow it, the newest change winning; signed out, it stays on this device. **Reset to defaults**, at the foot of Tune this app, puts it back to Horizontal, and signed in your other devices follow that too.`,
  },
  {
    id: 'select-several',
    title: 'Selecting several marks at once',
    summary: 'Draw a box round several marks, then move or delete them together.',
    group: 'How it works',
    body: `You can select several marks at once (boxes, ticks, highlights, text and the rest), then move them or delete them together.

## On a phone or tablet

1. Make sure no drawing tool is in hand. In the phone app, tap **Done** to put **Mark up** away, or tap **Fill**.
2. Press and hold an empty part of the page. After a moment a small orange dot shows under your finger. (Pressing and holding a word selects the word instead, with a **Copy** button over it.)
3. Without lifting your finger, drag. A box follows it.
4. Let go. Every mark the box touches is selected.

A quick swipe still moves through the pages, and a tap on an empty part of the page clears the selection.

## On a computer

With the **Select** tool, drag across an empty part of the page. Shift-click a mark to add it to the selection or take it out.

## Once they are selected

- Drag any one of them to move them all.
- Tap the red bin beside them to delete them all. **Undo** brings them all back in one step.

On a computer the box leaves highlighter strokes out, so it does not pick up the highlighting under the text you are boxing. Click a highlight to select it on its own. On a phone or tablet the box takes highlights too, because **Mark up** starts with the highlighter.`,
  },
  {
    id: 'send-to-sign-security',
    title: 'How secure is a certified signature?',
    summary: 'What is encrypted, what our server can see, and how the audit trail works.',
    group: 'Privacy and security',
    body: `A certified signature, offered on the Universal PDF website and in the desktop app, is the one feature where your document has to leave your device: it is stored so the signer can open it and so there is a record. Here is exactly what that involves. Sending a PDF for signature without it uploads nothing; the file goes only where you send it.

## Encryption, in plain terms

- **In transit:** everything between the app and our server travels over HTTPS, so it is encrypted on the way.
- **At rest:** the stored document is kept in private, encrypted storage that is not publicly readable.
- **Not end-to-end:** we hold the keys to that storage, so our systems can read the document. That is necessary for the server to hand it to the signer and to fingerprint each version. Protecting it is a promise about how we run things, not a mathematical guarantee. If that matters for a particular document, do not send it this way.

Email is a separate matter. If the app emails the PDF as an attachment, it is as private as the recipient's mailbox and anywhere the email is forwarded.

## The link is the key

Each signer's link contains a long random code that cannot practically be guessed. When it is opened, our server checks the code and, if it is valid, gives the browser a temporary address for the document that works for 10 minutes. Links stop working after 30 days, and once a person has signed, their link cannot be used to sign again.

## Anyone with the link, or only the addressee

With **anyone with the link**, whoever holds the link can open and sign. If the email is forwarded, the new reader can sign.

With **only the person you address it to**, the document does not open until the visitor proves they can read the address you entered:

- They type the address. If it matches, a 6-digit code is emailed to the address you entered, never to anything the visitor typed.
- The code lasts 10 minutes and allows 5 tries, shared with the PIN if there is one. At most 5 codes can be sent per link, at least a minute apart.
- Once verified, they have 4 hours to read and sign.
- You can also require a 6-digit PIN, which the app generates for you to pass on by phone or text. Only a salted SHA-256 fingerprint of the PIN is stored, which is why it cannot be shown to you again.

## The audit trail

Each time a signed copy comes back, our server calculates its SHA-256 fingerprint and records it alongside the fingerprint of the version it replaced. Change a single byte of the file and its fingerprint changes completely, so anyone can check a copy of the document against the certificate. Each event is logged with the time according to our server, the signer's email address, their IP address and browser details. The public certificate shows the country only, never the full IP address.

The certificate page can be viewed by anyone who has its link, so share it as carefully as the document.`,
  },
  {
    id: 'locking-a-pdf',
    title: 'Locking a PDF with a password',
    summary: 'The encryption used, why the password is everything, and what to do if you forget it.',
    group: 'Privacy and security',
    body: `In the advanced export options you can lock a PDF with a password or a PIN. Anyone who opens the file then needs the password to see anything in it, in any PDF app that supports modern PDF encryption.

## What the lock actually does

Universal PDF uses the strongest encryption the PDF standard offers: **AES-256**, as defined in PDF 2.0. The text, pictures and other contents are sealed with a random 256-bit key created for that file. That key is itself locked with your password.

The encryption happens on your device. Your password is never sent anywhere, and we never see it.

## Why the password is everything

AES-256 itself is not the weak point. The only practical way into a well-locked file is to guess the password, over and over. PDF 2.0 makes each guess deliberately slow, which helps a great deal, but someone with powerful hardware and time can still try a very large number of guesses.

So the app shows you roughly how long your password would hold out against a determined attacker, and it is deliberately cautious. A 4-digit PIN falls in moments. A long passphrase of several unrelated words can hold out for longer than anyone will wait. Match the password to how much the document matters.

## What it does not do

Some apps offer to stop people printing or copying a PDF without a password. Those restrictions are only requests to the reading app, and they are easy to remove, so Universal PDF does not offer them. Whoever has the password can do anything with the document.

## If you forget the password

Nobody can recover it, including us. There is no reset and no back door. Keep your password somewhere safe, or keep an unlocked copy somewhere secure.

## Opening locked PDFs

Universal PDF can open PDFs locked with AES-256 by other apps. It asks for the password and unlocks the file on your device. Some PDFs use older encryption schemes that the app cannot open; use the app that locked them instead.

Tip: passwords made of Western European letters, numbers and common symbols work reliably in every PDF app. Some apps handle other characters, such as Greek, Cyrillic or Chinese letters or emoji, differently, so the app warns you if your password includes any.`,
  },
]

export default articles
