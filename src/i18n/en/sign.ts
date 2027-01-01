// Signatures, stamps, sign on a phone, send to sign, sign requests and certificates, and the local backup dialog.
// English is the source of truth: add a key here first, then to every other language.
export default {
  // Shared across this namespace
  'cancel': 'Cancel',
  'save': 'Save',
  'clear': 'Clear', // verb, button that wipes the drawn signature
  'close': 'Close',
  'delete': 'Delete',
  'send_to_sign': 'Send to sign',
  // Send for signature (the plain route: share the PDF, nothing uploaded) and the certified route
  'send_for_signature': 'Send for signature',
  'sfs_intro': 'Share this PDF with whoever needs to sign it. Each “Sign here” box goes in as a real signature field, so they can sign it in Universal PDF, Adobe Acrobat or Reader, or Apple Preview.',
  'sfs_private': 'Nothing is uploaded and nobody needs an account. The file goes only where you send it.',
  'sfs_sign_first': 'Signing it as well? Sign your own box first, and the copy you share already carries your signature.',
  'sfs_preparing': 'Preparing the PDF…',
  'sfs_share': 'Share…',
  'sfs_download': 'Download PDF',
  'sfs_save': 'Save PDF…',
  'sfs_done': 'Done. Now send the file to the person who needs to sign it.',
  'sfs_failed': 'The PDF could not be prepared: {error}',
  'sfs_redact_body': 'The shared copy is flattened: the text under each black box is removed for good. Type {word} to confirm.',
  'sfs_certified_title': 'Need proof? Get a certified signature',
  'sfs_certified_body': 'We keep a copy, email the signer a link, and give you both a certificate with an audit trail, kept for 7 years. An owner or admin of the company (with no company, the person who sent it) can delete the signed document sooner. You need a free Universal ID; the signer doesn’t.',
  'sfs_certified_button': 'Certified signature…',
  'certified_title': 'Certified signature',
  'menu_send_plain_hint': 'Share the PDF with signature fields anyone can sign. No upload, no account.',
  'menu_send_needs_box': 'Place a signature box first, then send the PDF to be signed.', // under the greyed-out Send for signature button
  'sending': 'Sending…',
  'loading': 'Loading…',
  'none_yet': 'None yet.',
  'open_universal_pdf': 'Open Universal PDF',
  'could_not_store': 'Could not store this PDF.',
  'default_signature_name': 'Signature {n}', // default name of a saved signature in the library, n = its number
  'default_stamp_name': 'Stamp {n}', // default name of an imported stamp in the library, n = its number
  'main_signature_name': 'Universal ID signature', // the library entry for the signature saved to the user's Universal ID (their main signature)

  // SignaturePad
  'pad_title_draw': 'Draw signature',
  'pad_mode_draw': 'Draw', // tab: draw the signature with the mouse/finger here
  'pad_requires_live': 'This box asks to be signed here rather than with an uploaded image. Drawing it on your phone counts: that is drawn ink too.',
  'pad_qr_label': 'signing on your phone', // read after "QR code for …" by screen readers
  'pad_qr_title': "Point your phone's camera at this code",
  'pad_qr_hint': 'Then enter this PIN on your phone:',
  'pad_scan_hint': 'Scan with your phone, then enter this PIN:',
  'pad_received': 'Signature received ✓',
  'pad_waiting': 'Waiting for your phone…',
  'pad_name_placeholder': 'Signature name (optional)',
  'pad_advanced': 'Advanced options',
  'pad_realistic': 'Make it look more realistic',
  'pad_add_details': 'Add your details',
  'pad_details_label': 'Details to show under the signature',
  'pad_add_date': 'Add date',
  'pad_date_label': 'Date line under the signature',
  'pad_when_placed': 'When placed',
  'pad_with_signature': 'With signature', // placement option: labels baked into the signature image
  'pad_separate_click': 'Separate lines', // placement option: each label as its own text under the signature
  'pad_separate_hint': '“Separate lines” puts each line under the signature as its own text, so you can drag any of them into a form’s own field.',

  // SignatureMenu
  'menu_sign': 'Sign', // toolbar button / menu name (verb)
  'menu_sign_short': 'Sign', // phone tool bar label, one short word
  'menu_sign_title': 'Sign: place a signature, a stamp, or a “Sign here” box',
  'menu_tab_signatures': 'Signatures',
  'menu_tab_stamps': 'Stamps',
  'menu_tab_request': 'Request', // tab for requesting a signature from someone
  'default_menu_tab': 'Sign menu opens on', // Tune this app row: the tab the Sign menu shows first (also set by double-tapping a tab),
  'default_pad_mode': 'New signature opens on', // Tune this app row: Draw or Send to sign, whichever the signature pad shows first,
  'menu_request_intro': 'Drop a “Sign here” box on the page. It becomes a signature field that can be signed in Universal PDF, Adobe Acrobat or Apple Preview.',
  'menu_request_details': 'Request name and date', // one switch: Name: and Date: fill-in fields under the box
  'menu_request_label': '“Please sign here” label', // one switch: a label above the box
  'menu_require_live': 'Require live signature',
  'menu_require_live_tooltip': 'This stops the user from uploading an image of their signature. Signing on a phone is still allowed: that is drawn ink too.',
  'menu_draw_box': 'Draw the box on the page…',
  'menu_place_box': 'Place signature box',
  'menu_drag_hint': 'Then drag a rectangle where the signature should go.',
  'menu_no_signatures': 'No signatures yet',
  'menu_no_signatures_hint': 'Draw yours once and it’s kept on this device, ready for next time.', // under menu_no_signatures, above the Draw new / Import image buttons
  'menu_no_stamps': 'No saved stamps yet',
  'menu_no_stamps_hint': 'Start with a preset below, or import an image of your own.', // under menu_no_stamps, above the Preset stamps / Import image buttons
  'menu_delete_named': 'Delete {name}',
  'menu_draw_new': '+ Draw new',
  'menu_import_image': '+ Import image',
  'menu_preset_stamps': '+ Preset stamps',

  // StampPicker
  'stamp_approved': 'Approved', // stamp name
  'stamp_approved_text': 'APPROVED', // word drawn on the stamp, in capitals
  'stamp_confidential': 'Confidential',
  'stamp_confidential_text': 'CONFIDENTIAL',
  'stamp_draft': 'Draft',
  'stamp_draft_text': 'DRAFT',
  'stamp_received': 'Received',
  'stamp_received_text': 'RECEIVED',
  'stamp_reviewed': 'Reviewed',
  'stamp_reviewed_text': 'REVIEWED',
  'stamp_void': 'Void',
  'stamp_void_text': 'VOID',
  'stamp_paid': 'Paid',
  'stamp_paid_text': 'PAID',
  'stamp_not_approved': 'Not Approved',
  'stamp_not_approved_text': 'NOT APPROVED',
  'stamp_today': 'Today’s date', // the date stamp: today's date drawn on it
  'stamp_new': 'New stamp',
  'stamp_choose': 'Choose a Stamp',
  'stamp_text': 'Stamp text',
  'stamp_text_placeholder': 'e.g. URGENT',
  'stamp_border_shape': 'Border shape',
  'stamp_shape_oval': 'Oval',
  'stamp_shape_rect': 'Rectangle',
  'stamp_colour': 'Colour',
  'stamp_colour_named': 'Colour {color}', // color = a hex code like #dc2626
  'stamp_colour_own': 'Each stamp’s own colour', // first colour choice: each ready-made stamp keeps its usual colour
  'stamp_preview': 'Preview',
  'stamp_preview_empty': 'Type some text to preview',
  'stamp_save_mine': 'Save to my stamps',
  'stamp_saved': 'Your saved stamps',
  'stamp_remove': 'Remove saved stamp',
  'stamp_remove_named': 'Remove {name}',
  'stamp_place_hint': 'Click a stamp then click on the PDF to place it. Resize with handles.',

  // SignatureImport
  'import_could_not': 'Could not import image',
  'import_not_image': 'Please choose an image file (PNG, JPG, etc.)',
  'import_title_stamp': 'Import stamp',
  'import_title_signature': 'Import signature',
  'import_choose': 'Choose an image',
  'import_processing': 'Processing…',
  'import_preview_alt': 'Signature preview',
  'import_no_preview': 'No preview',
  'import_keep_bg': 'Keep the white background', // tick box, unticked by default: the white behind an imported signature is removed unless this is ticked
  'import_choose_different': 'Choose different file',
  'import_name_placeholder': 'Name (optional)',

  // SignMobilePage
  'mobile_sent': 'Signature sent',
  'mobile_sent_body': 'You can return to Universal PDF: the signature has been applied there.',
  'mobile_intro': 'Draw your signature, enter the PIN shown in Universal PDF, then send.',
  'mobile_pin': 'PIN',
  'mobile_error': 'Draw a signature and enter the 6-digit PIN shown in Universal PDF.',
  'mobile_send': 'Send signature to Universal PDF',

  // SignRequestGate
  'gate_could_not_send': 'Could not send a code.',
  'gate_your_email': 'your email', // fills {email} in gate_code_sent when the address is unknown
  'gate_code_sent_one': 'Code sent to {email}. It lasts {count} minute.',
  'gate_code_sent_other': 'Code sent to {email}. It lasts {count} minutes.',
  'gate_did_not_work': 'That did not work.',
  'gate_err_mismatch': 'That isn’t the address this document was sent to.',
  'gate_err_too_soon_one': 'Please wait {count} second before asking for another code.',
  'gate_err_too_soon_other': 'Please wait {count} seconds before asking for another code.',
  'gate_err_too_many_sends': 'Too many codes have been sent for this link. Ask the sender to send it again.',
  'gate_err_code_expired': 'That code has expired. Ask for a new one.',
  'gate_err_too_many_attempts': 'Too many wrong tries. Ask for a new code.',
  // With a PIN as well, which of the two was wrong is never said.
  'gate_err_tries_left_one': 'That did not match. {count} try left.',
  'gate_err_tries_left_other': 'That did not match. {count} tries left.',
  'gate_err_no_match': 'That did not match. Ask for a new code.',
  'gate_title': 'A document is waiting for your signature',
  'gate_sent_to': 'It was sent to {email}. Confirm that address to open {doc}.',
  'gate_confirm_email': 'Confirm your email address to open {doc}.',
  'gate_email_label': 'Your email address',
  'gate_wait': 'Wait {seconds}s', // countdown before another code can be sent; s = seconds
  'gate_email_me': 'Email me a code',
  'gate_code_label': '6-digit code from your email',
  'gate_pin_label': 'PIN from the sender',
  'gate_pin_hint': 'The sender was asked to give you this by phone or text, not by email.',
  'gate_checking': 'Checking…',
  'gate_open': 'Open the document',
  'gate_different': 'Use a different address, or send another code',
  'gate_forwarded': 'The sender asked that only the person this was addressed to can open it. If you were forwarded this link, ask them to send it to you directly.',
  'gate_uid_verified': 'You’re signed in with the Universal ID this was sent to, so you don’t need an emailed code.', // signed in with the matching account: the emailed-code step is skipped
  'gate_use_code': 'Use an emailed code instead',

  // SignRequestPage
  'request_expired': 'This signing link has expired. Ask the sender for a fresh one.',
  'request_already_signed_nothing': 'You have already signed this document: nothing left to do.',
  'request_completed_nothing': 'This document is now fully signed by everyone: nothing left to do.',
  'request_deleted': 'The sender has removed this document, so it can no longer be signed.',
  'request_invalid': 'This signing link is invalid.',
  'request_download_failed': 'Could not download the document ({status}).', // status = HTTP status code
  'request_confirm_empty': 'You haven’t signed or added anything yet. Send it back as-is?',
  'request_confirm_empty_yes': 'Send it back',
  'request_verification_expired': 'Your confirmation expired. Confirm your email again and your signature will be sent.',
  'request_already_signed': 'You have already signed this document.',
  'request_already_completed': 'This document is already fully signed by everyone.',
  'request_could_not_send_back': 'Could not send the signed document back.',
  'request_cant_open': "Can't open this document",
  'request_fully_signed': 'Fully signed',
  'request_signature_in': 'Your signature is in',
  'request_done_completed': "Every party has now signed {doc}. Everyone's been notified.",
  'request_done_partial': "Your signature on {doc} is recorded. It now goes to the other party to counter-sign; everyone's notified once it's complete.",
  'request_kept_until': 'We keep the signed copy and its certificate until {date} (7 years), then delete them. Download your copy to keep it for longer. An owner or admin of the sender’s company (with no company, the person who sent the request) can delete them sooner.', // {date} = the date the copy is deleted
  'request_kept_after': 'Once everyone has signed, the signed copy and its certificate are kept for 7 years, then deleted. An owner or admin of the sender’s company (with no company, the person who sent the request) can delete them sooner.',
  'request_download_copy': 'Download your copy',
  'request_view_cert': 'View the certificate',
  'request_loading': 'Loading document…',
  'request_asked': "You've been asked to sign",
  'request_hide': 'Hide',
  'request_sign_here': 'Sign here', // name of the signature-request box on the page
  'request_hint': 'Tap a {box} box (or use the Sign tool) to add your signature, then send it back.', // box = "Sign here" in bold
  'request_sending_back': 'Sending back…',
  'request_finish_send': 'Finish & send back to sender',
  'request_finish_signing': 'Finish signing →',
  'request_uid_verified': 'Verified by your Universal ID, no emailed code needed.',
  'request_uid_recorded': 'You’re signed in with the Universal ID this was sent to, so your signature is recorded as verified by it.',
  'offline_banner': 'You’re offline. You can still sign. It will be sent back as soon as you’re online.',
  'offline_not_cached': 'You’re offline, and this document hasn’t been opened on this device before. Connect to the internet and open the link again.',
  'offline_queued_title': 'Signed, waiting to send',
  'offline_queued_body': 'Your signed copy of {doc} is saved on this device and will be sent back automatically as soon as you’re online. Keep this page open, or open the link or Universal PDF again later.', // {doc} is the document name, shown in bold
  'offline_send_now': 'Send now',
  'offline_sending': 'Sending…',
  'offline_still_offline': 'Still offline. It will be sent when the connection is back.',
  'offline_needs_verification': 'Confirm your email address to send your signed copy of {doc}.',
  'offline_confirm_send': 'Confirm and send',
  'offline_stale': 'Someone else signed {doc} after you opened it, so your copy can’t be sent back as it is: it would erase their signature. Open the latest version and sign again. Your copy is still here to download.',
  'offline_open_latest': 'Open the latest version',
  'offline_failed': 'Your signed copy of {doc} couldn’t be sent back: {error}',
  'offline_sent_toast': 'Your signed copy of {name} was sent back.',
  'gate_offline': 'You’re offline. Connect to the internet to get and check your code: nothing you try offline uses up any of your tries.',

  // SignCertificatePage
  'cert_action_opened': 'Opened the document',
  'cert_action_signature': 'Signature added',
  'cert_action_annotation': 'Annotation added',
  'cert_action_highlight': 'Highlight added',
  'cert_action_text': 'Text added',
  'cert_action_other': 'Other edit',
  'cert_action_completed': 'Completed: all parties signed',
  'cert_action_verified': 'Confirmed their email address',
  'cert_method_universal_id': 'Verified by Universal ID', // how the signer proved who they are, on the certificate (platform 0338)
  'cert_method_universal_id_pin': 'Verified by Universal ID and PIN',
  'cert_method_email_code': 'Verified by emailed code',
  'cert_method_email_code_pin': 'Verified by emailed code and PIN',
  'cert_loading': 'Loading certificate…',
  'cert_not_found': 'Certificate not found',
  'cert_not_found_body': 'This certificate link is invalid or has been removed.',
  'cert_heading': '🔏 Signing certificate',
  'cert_issued': 'Issued {date}',
  'cert_in_progress': 'In progress',
  'cert_requester': 'Requester', // party who sent the document for signing
  'cert_recipient': 'Recipient', // party the document was sent to
  'cert_pending': 'Pending',
  'cert_document': 'Document',
  'cert_download_pdf': 'Download PDF',
  'cert_iframe_title': 'Signed document',
  'cert_copy_removed': 'The stored copy has been removed by the owner. The verified record below still stands.',
  'cert_kept_until': 'This signed copy and certificate are kept until {date} (7 years after signing), then deleted. An owner or admin of the sender’s company (with no company, the person who sent the request) can delete them sooner.', // {date} = the date the copy is deleted
  'cert_kept_after': 'Once everyone has signed, the signed copy and this certificate are kept for 7 years, then deleted. An owner or admin of the sender’s company (with no company, the person who sent the request) can delete them sooner.',
  'cert_activity_log': 'Activity log',
  'cert_activity_hint': 'Every action recorded server-side against a SHA-256 hash chain.',
  'cert_col_when': 'When',
  'cert_col_who': 'Who',
  'cert_col_action': 'Action',
  'cert_col_region': 'Region',
  'cert_col_hash': 'Document hash',
  'cert_no_activity': 'No activity recorded yet.',
  'cert_original_sha': 'Original SHA-256',
  'cert_final_sha': 'Final SHA-256',
  'cert_footer': 'Universal PDF · Universal Simulation. A tamper-evident record of an electronic signature, legally binding to the extent your jurisdiction and local laws allow. This is not legal advice.',

  // SendToSignDialog
  'send_status_pending': 'Awaiting signatures',
  'send_status_partial': 'Partly signed',
  'send_status_completed': 'Completed',
  'send_confirmation_resent': 'Confirmation email re-sent to {email}.',
  'send_not_verified': 'Not verified yet. Click the link in your email first.',
  'send_protect_needs_email': 'Enter the recipient’s email address: a protected link is checked against it.',
  'send_could_not_create': 'Could not create the signing link.',
  'send_could_not_protect': 'Could not protect this link ({error}), so it has not been shared. Nothing was sent.',
  'send_unknown_error': 'unknown error',
  'send_could_not_copy': 'Could not copy. Select the link text and copy it manually.',
  'send_locked_to': 'This link is locked to {email}. Create a new link to send it to a different address.',
  'send_invalid_email': 'Enter a valid email address.',
  'send_could_not_email': 'Could not send the email.',
  'send_could_not_revoke': 'Could not revoke the link.',
  'send_intro': 'Store this PDF online and get a link that opens it ready to sign. No account needed on their side. Both you and your recipient sign (in any order); every action is logged to a tamper-evident certificate.',
  'send_legal': 'Signatures are legally binding to the extent your jurisdiction and local laws allow.',
  'send_needs_id': "Create a {id} to send PDFs for signing for FREE. It keeps the document in your account and tells you when it's been signed.", // id = "Universal ID" in bold
  'send_create_id': 'Create a free Universal ID →',
  'send_verify_title': 'Verify your email to send for signature',
  'send_verify_body': 'We emailed a confirmation link to {email}. Documents are sent in your name, so your address must be verified first.',
  'send_resend': 'Resend confirmation email',
  'send_recheck': "I've verified. Check again",
  'send_step1': '1 · Save online & create the link',
  'send_open_pdf_first': 'Open a PDF first.',
  'send_add_box_first': 'Add a “Sign here” box first',
  'send_add_box_body': 'Every sign request needs at least one signature box so the signer knows where to sign. Open the {menu} menu → {item} and drop one where each person should sign, then come back here.', // menu = "Sign ▾", item = "Place signature box", both in bold
  'send_only_recipient': 'Only {email} can open and sign {doc}. They must confirm a code sent to that address (expires in 30 days, or when you delete the stored copy):',
  'send_anyone': 'Anyone with this link can open and sign {doc} (expires in 30 days, or when you delete the stored copy):',
  'send_pin_title': 'Read this PIN to them by phone or text, not by email',
  'send_pin_body': 'Write it down now. It is not stored, so it cannot be shown again. If it is lost you will need to send a new link.',
  'send_copied': '✓ Copied',
  'send_copy_link': 'Copy link',
  'send_sign_your_part': '✍ Sign your part →',
  'send_view_cert': '🔏 View certificate',
  'send_redactions_one': '{count} redaction will be applied permanently',
  'send_redactions_other': '{count} redactions will be applied permanently',
  'send_redact_body': 'The stored copy is flattened: the text under each black box is removed for good. Type {word} to confirm.', // word = REDACT, which must be typed exactly and is not translated
  'send_who_can_open': 'Who can open it',
  'send_anyone_label': 'Anyone with the link',
  'send_anyone_hint': 'Simplest. If the email is forwarded, whoever receives it can sign.',
  'send_only_label': 'Only the person you address it to',
  'send_only_hint': 'They enter their email address and a code we send them, before the document opens. A forwarded link is no use to anyone else.',
  'send_recipient_email': "Recipient's email address",
  'send_code_always_here': 'The code is always sent here, whatever address the visitor types.',
  'send_also_pin': 'Also ask for a PIN',
  'send_also_pin_hint': "We'll generate one to read out to them by phone or text. Use it if their inbox itself might not be private.",
  'send_storing': 'Storing…',
  'send_store_create': 'Store online & create sign link',
  'send_step2': '2 · Email it to someone',
  'send_step2_hint': "They'll get the PDF attached plus a button to sign it online. You'll be emailed when it's signed.",
  'send_sent_to': "✓ Sent to {to}. We'll email you at {email} once it's signed.",
  'send_mailto': 'Opened a draft in your email app with the signing link. Send it from there.',
  'send_send': 'Send',
  'send_your_requests': 'Your sign requests',
  'send_to_recipient': 'to {email}', // "sent to" someone, before the date in the request list
  'send_cert_title': 'Open the tamper-evident certificate',
  'send_certificate': 'Certificate',
  'send_revoke_title': 'Revoke this signing request',
  'send_revoke': 'Revoke',
  'send_noun_one': 'sign request', // a row in Your sign requests, for Select all / Delete selected
  'send_noun_other': 'sign requests',
  'send_select_aria': 'Select {name}',
  'send_delete_many_one': 'Delete {count} sign request? Its link stops working and the copy stored online is deleted. This cannot be undone.', // Delete selected's confirm: deleting a request revokes its links and deletes the stored PDF
  'send_delete_many_other': 'Delete {count} sign requests? Their links stop working and the copies stored online are deleted. This cannot be undone.',
  'send_delete_many_button': 'Delete',
  'send_delete_many_failed': '{count} could not be deleted: {error}', // after Delete selected, when some failed
  'send_delete_signed_title': 'Delete this signed document?', // heading of the confirm shown before a fully signed request is deleted early (owners and admins of the company, or the sender of a personal one)
  'send_delete_signed_body': 'It is fully signed. Deleting it removes the signed copies and the signing record, and its certificate link will stop working. The files are removed overnight. This cannot be undone.', // that confirm: the certificate link is the public page that proves the signing
  'send_delete_signed_keep': 'Keep', // the button that leaves the signed document where it is
  'send_delete_signed_refused': 'Only an owner or admin of the company can delete a signed document.', // shown when the server refuses the delete of a fully signed request
  'send_remind': 'Remind',
  'send_reminding': 'Sending…',
  'send_reminded': 'Reminder sent',
  'send_remind_title': 'Email the signer their link again (at most once a day)',
  'send_remind_too_soon': 'You can send another reminder from {time}',
  'send_remind_failed': 'Couldn’t send the reminder.',
  'send_remind_no_email': 'There’s no email address to remind. Copy the link instead.',

  // HostedStoreDialog
  'hosted_title': 'Back up this PDF',
  'hosted_browser': 'Save to browser',
  'hosted_browser_chip': 'Local · temporary',
  'hosted_browser_body': 'This PDF is already kept on this device automatically, so a refresh reopens it. It stays in this browser and never leaves it.',
  'hosted_browser_body_locked': 'Not for this PDF. It was locked when you opened it, so no copy is kept on this device.',
  'hosted_desktop': 'Save to desktop',
  'hosted_desktop_chip': 'Re-import later',
  'hosted_desktop_body': 'Download this PDF and your annotations as one backup file. Import it any time, on any device, to carry on editing exactly where you left off.',
  'hosted_download_backup': 'Download backup',
  'hosted_importing': 'Importing…',
  'hosted_import_backup': 'Import a backup',
  'hosted_open_to_backup_or_import': 'Open a PDF to back it up, or import a backup to restore one.',

  // saved stamp names (SignatureMenu, StampPicker)
  'stamp_named': '{name} Stamp', // {name} is the stamp's own word, e.g. APPROVED

  // Lock saved signatures (phone app: SignatureVaultRow, SignatureMenu; lib/signatureVault.ts)
  'vault_row': 'Lock saved signatures',
  'vault_note': 'Ask for {method} before they show',
  'vault_face_id': 'Face ID',
  'vault_touch_id': 'Touch ID',
  'vault_biometric': 'your fingerprint or screen lock',
  'vault_passcode': 'your passcode',
  'vault_unlock': 'Unlock saved signatures',
  'vault_locked': 'Your saved signatures are locked.',
  'vault_reason_lock': 'Lock your saved signatures',
  'vault_reason_unlock': 'Unlock your saved signatures',

  // ── Scan to sign: a signature sent from the UNI·SIM Hub phone app ─────────
  'attest_heading': 'Signature sent from a phone', // heading over the line below on a printed signing record (printed in capitals)
  'attest_line': 'Signed by {email} via Universal ID · {time}', // under a signature received from the UNI·SIM Hub phone app; {email} is the signer's confirmed Universal ID email, {time} when our server recorded it. Universal ID is a product name: keep it
  'attest_check': 'Check', // link after that line: opens the public check of that signature

  // ── The Signing record page at the end of a saved PDF (lib/signingRecord.ts) ──
  'record_title': 'Signing record', // title of the page added at the end of a saved PDF when a signature on it came from the UNI·SIM Hub phone app
  'record_intro': 'Universal PDF added this page when the document was saved, because a signature on it was sent from the UNI·SIM Hub phone app by a Universal ID with a confirmed email.', // printed under that title
  'record_image': 'The signature as the phone sent it', // label over the picture of the signature on that page (printed in capitals)
  'record_limits': 'What this shows: that the Universal ID named here sent exactly this signature image from the UNI·SIM Hub app, at the time shown. It does not show who placed it on this document, or that the document is unchanged since.', // small print at the foot of that page: what it does and does not prove
  'record_note': 'A Signing record page goes at the end: who sent the signature from the UNI·SIM Hub app, with a QR code to check it.', // note in the export and share screens, shown only when such a signature is on the document
}
