// Tool bar, page viewer, find bar, page navigator, placement hints, form fields, links.
// English is the source of truth: add a key here first, then to every other language.
export default {
  // Shared
  'common.cancel': 'Cancel',

  // Toolbar — colour swatches
  'toolbar.color_black': 'Black',
  'toolbar.color_white': 'White',
  'toolbar.color_red': 'Red',
  'toolbar.color_blue': 'Blue',
  'toolbar.color_green': 'Green',
  'toolbar.color_yellow': 'Yellow',
  'toolbar.color_purple': 'Purple',
  // Toolbar — drawing shapes
  'toolbar.shape_tick': 'Tick', // a check mark ✓ drawn on the page
  'toolbar.shape_cross': 'Cross', // an ✗ mark drawn on the page
  'toolbar.shape_line': 'Line',
  'toolbar.shape_box': 'Box', // rectangle shape
  'toolbar.shape_circle': 'Circle',
  // Toolbar — select tools (menu label + one-line help)
  'toolbar.tool_select': 'Select',
  'toolbar.tool_select_help': 'Click to move, resize or edit. On desktop, drag empty space to select many',
  'toolbar.tool_select_area': 'Select area',
  'toolbar.tool_select_area_help': 'Drag a box to select many edits, then move/resize/rotate them together',
  'toolbar.tool_select_area_touch_help': 'Press and hold, then drag a box to select many edits — a plain swipe still scrolls the document',
  'toolbar.tool_select_area_gesture': 'hold, then drag', // very short hint under a phone button
  'toolbar.tool_select_text': 'Select text',
  'toolbar.tool_select_text_help': "Drag over the PDF's own text to select it, then copy (Ctrl/⌘C)",
  'toolbar.tool_hand': 'Hand', // the pan tool
  'toolbar.tool_hand_help': 'Drag to pan around the PDF without selecting',
  // Toolbar — desktop tool buttons (tooltips)
  'toolbar.select_group_hand': 'Hand — drag to pan',
  'toolbar.select_group_area': 'Select area — drag a box',
  'toolbar.select_group_text': 'Select text — drag to copy the PDF text',
  'toolbar.select_group_select': 'Select / move',
  'toolbar.tool_with_options': '{tool} — tap again or long-press for options', // {tool} is a tool name such as "Free draw"
  'toolbar.swatch_more_colours': '{colour} — click again for more colours', // {colour} is a colour name such as "Black"
  'toolbar.custom_colour': 'Custom colour',
  'toolbar.add_colour': 'Add a colour to the toolbar (two at most)', // the rainbow in the colour bar: the colour picked becomes a shortcut
  'toolbar.highlight_size': 'Highlighter size',
  'toolbar.highlight_size_value': 'Highlighter size: {size}px',
  'toolbar.open_select_options': 'Open select options',
  'toolbar.close_select_options': 'Close select options',
  'toolbar.open_text_options': 'Open text options',
  'toolbar.close_text_options': 'Close text options',
  'toolbar.open_drawing_tools': 'Open drawing tools',
  'toolbar.close_drawing_tools': 'Close drawing tools',
  'toolbar.open_colours': 'Open colours',
  'toolbar.close_colours': 'Close colours',
  'toolbar.tool_add_text': 'Add text',
  'toolbar.size': 'Size', // font size label
  'toolbar.font': 'Font',
  'toolbar.fewer_fonts': 'Fewer fonts',
  'toolbar.more_fonts': 'More fonts',
  'toolbar.show_fewer_fonts': 'Show fewer fonts',
  'toolbar.show_more_fonts': 'Show more fonts',
  'toolbar.tool_free_draw': 'Free draw',
  'toolbar.tool_highlighter': 'Highlighter',
  'toolbar.tool_sticky_note': 'Sticky note', // a pastel card you place and type on
  'toolbar.stroke': 'Stroke', // line thickness label
  'toolbar.colour': 'Colour',
  'toolbar.upload_image': 'Upload and place an image',
  'toolbar.add_qr_code': 'Add a QR code',
  'toolbar.export': 'Export', // button, opens the save/export dialog
  // Toolbar — phone bottom bar (very short labels under icons)
  'toolbar.mobile_select': 'Select', // phone tool bar: the Select tool, one short word
  'toolbar.mobile_select_area': 'Area', // short for "Select area"
  'toolbar.mobile_select_text': 'Text', // short for "Select text"
  'toolbar.mobile_draw': 'Draw',
  'toolbar.mobile_text': 'Text', // the add-text tool
  'toolbar.mobile_image': 'Image',
  'toolbar.mobile_qr': 'QR', // QR code
  'toolbar.mobile_undo': 'Undo',
  'toolbar.mobile_save': 'Save',

  // PdfViewer — bottom page / zoom bar
  'bar.show_pages': 'Show pages',
  'bar.pages': 'Pages', // the page list panel
  'bar.page_count_one': '{count} page',
  'bar.page_count_other': '{count} pages',
  'bar.present_title': 'Present full screen (F)',
  'bar.present': 'Present', // verb, starts slideshow mode
  'bar.zoom_out': 'Zoom out',
  'bar.zoom_presets': 'Zoom presets',
  'bar.zoom_reset': 'Reset to 100% (actual size)',
  'bar.zoom_max': 'Maximum zoom for this document ({percent}%)',
  'bar.zoom_in': 'Zoom in',
  'bar.xfa_notice': "This is an Adobe XFA form. You can view and fill it; downloading saves your entries. Annotation and redaction tools don't apply, and complex dynamic forms may render only partially.",

  // FindBar
  'find.placeholder': 'Find in document',
  'find.previous_title': 'Previous match (Shift+Enter)',
  'find.previous': 'Previous match',
  'find.next_title': 'Next match (Enter)',
  'find.next': 'Next match',
  'find.more_actions': 'More actions',
  'find.close_title': 'Close (Esc)',
  'find.close': 'Close find',
  'find.fill': 'Fill', // label before the redaction colour swatches
  'find.fill_black': 'Black redaction',
  'find.fill_white': 'White redaction',
  'find.current_colour': 'Current colour {color}', // {color} is a hex code like #dc2626
  'find.redact_one': 'Redact this 1 match',
  'find.redact_one_detail': 'Just match {n} of {count} — then jump to the next',
  'find.redact_one_detail_none': 'The highlighted match — then jump to the next',
  'find.redact_all_warning': '{title} Automatic search may miss some instances — different spellings, formatting, or scanned text won\'t be caught. Please review the document manually after redacting.', // {title} is the bold sentence below
  'find.redact_all_warning_title': 'Double-check before proceeding.',
  'find.redact_all_none': 'Redact all matches',
  'find.redact_all_one': 'Redact all {count} match',
  'find.redact_all_other': 'Redact all {count} matches',
  'find.redact_all_detail_black': 'Blocks out every match — text is removed on export',
  'find.redact_all_detail_white': 'Whites out every match — text is removed on export',

  // FormFieldLayer
  'form.click_to_fill': 'Click to fill: {name}', // {name} is the form field's own name from the PDF

  // LinkLayer
  'link.open': 'Open link: {label}', // {label} is the link's address
  'link.go_to_page': 'Go to page {page}',
  'link.check_title': 'Check this link before you open it', // title of the box shown before opening a risky link from inside a PDF
  'link.goes_to': 'Goes to', // label above the website name a link really opens, e.g. "Goes to example.com"
  'link.warn_insecure': 'Not encrypted (http://): anyone on the same network can see or change the page.',
  'link.warn_lookalike': 'This address uses letters from another alphabet, which can imitate a familiar name. Your browser will show it as {host}.', // {host} is the real address, never translated
  'link.warn_credentials': 'The part before “@” is not where this link goes. It really opens {host}.', // {host} is the real address, never translated
  'link.warn_ip': 'It points at a number (an IP address) instead of a named website.',
  'link.warn_shortener': 'It’s a shortened link, so you can’t see where it really goes until you open it.',
  'link.open_anyway': 'Open anyway ↗', // button; keep the ↗ arrow
  'link.blocked_title': 'This link won’t be opened', // title of the box shown when a PDF's link could run code
  'link.blocked': 'This link holds a “{scheme}:” address, which could run code or open files on your device. Universal PDF won’t open it.', // {scheme} is e.g. javascript or data, never translated

  // PageNavigator
  'nav.close': 'Close pages',
  'nav.delete_confirm': 'Delete page {page}? Any annotations on this page will also be removed.',
  'nav.delete_failed': 'Failed to delete page',
  'nav.reorder_failed': 'Failed to reorder pages',
  'nav.discard_order': 'Discard the new page order',
  'nav.apply_order_title': 'Apply the new page order',
  'nav.applying': 'Applying…',
  'nav.apply_order': 'Apply new order',
  'nav.drag_to_reorder': 'Drag to reorder',
  'nav.page': 'Page {page}',
  'nav.delete_blocked': 'Apply or discard the new page order first',
  'nav.delete_page_title': 'Delete page',
  'nav.delete_page': 'Delete page {page}',
  'nav.move_up_title': 'Move page up',
  'nav.move_up': 'Move page {page} up',
  'nav.move_down_title': 'Move page down',
  'nav.move_down': 'Move page {page} down',
  'nav.refresh': 'Refresh thumbnails',
  'nav.refresh_title': 'Redraw the thumbnails with your annotations on them',
  'nav.refresh_failed': 'Couldn’t refresh the thumbnails',
  'nav.turn': 'Turn page {page} 90° clockwise',
  'nav.turn_title': 'Turn 90° clockwise',
  'nav.apply_changes': 'Apply changes',
  'nav.delete_yes': 'Delete',
  'nav.delete_dont_ask': 'Don’t ask again',
  'nav.select': 'Select', // button: tick several pages, then save or delete them
  'nav.select_page': 'Select page {page}',
  'nav.select_all': 'All', // every page
  'nav.select_none': 'None', // no page
  'nav.save_one': 'Save as one PDF',
  'nav.save_each': 'Save a PDF for each page', // one file per ticked page, in a ZIP
  'nav.saving_pages': 'Saving…',
  'nav.save_failed': 'Those pages couldn’t be saved',
  'nav.delete_many_one': 'Delete {count} page? Any annotations on it will also be removed.',
  'nav.delete_many_other': 'Delete {count} pages? Any annotations on them will also be removed.',

  // PlacementHint — "Tap" on a touchscreen, "Click" with a mouse
  'placement.tap_name': 'Tap where the name should go',
  'placement.click_name': 'Click where the name should go',
  'placement.tap_details': 'Tap where the details should go',
  'placement.click_details': 'Click where the details should go',
  'placement.tap_date': 'Tap where the date should go',
  'placement.click_date': 'Click where the date should go',
  'placement.extra_detail': '“{text}”', // {text} is the name/details/date about to be placed; use your language's quote marks
  'placement.extra_detail_more_one': '“{text}” — {count} more after this',
  'placement.extra_detail_more_other': '“{text}” — {count} more after this',
  'placement.tap_stamp': 'Tap the page to place your stamp',
  'placement.click_stamp': 'Click the page to place your stamp',
  'placement.tap_signature': 'Tap the page to place your signature',
  'placement.click_signature': 'Click the page to place your signature',
  'placement.tap_qr_code': 'Tap the page to place your QR code',
  'placement.click_qr_code': 'Click the page to place your QR code',
  'placement.tap_image': 'Tap the page to place your image',
  'placement.click_image': 'Click the page to place your image',
  'placement.dont_show_again': "Don't show again",

  // Tune this app ▸ how the drawing tools behave (both off by default)
  'prefs.stay_on_tool': 'Stay on the last tool',
  'prefs.stay_on_tool_note': 'The pen and highlighter keep drawing, even over other marks, until you pick another tool.',
  'prefs.no_confirm': 'Don’t confirm annotations',
  'prefs.no_confirm_note': 'No colour, ✓ or bin after each stroke, line, shape, tick or cross, so you can keep going.',
  'prefs.note_top_left': 'Start sticky notes with the words at the top', // off (default): new sticky notes are centred
  'prefs.note_top_left_note': 'Otherwise a new note’s words are centred on it.',
  'prefs.note_set_size': 'Start sticky notes at a set text size', // off (default): new sticky notes fit their words to the card
  'prefs.note_set_size_note': 'Otherwise a new note’s words grow or shrink to fill it.',
  'prefs.no_delete_confirm': 'Don’t confirm page deletes',
  'prefs.no_delete_confirm_note': 'A page deleted from the Pages list goes straight away. Undo still brings it back.',
  // Tune this app ▸ Page scrolling
  'scroll.label': 'Page scrolling',
  'scroll.vertical': 'Vertical',
  'scroll.horizontal': 'Horizontal',
  // A finger's word selection on a touch screen: the button over the words
  'textcopy.copy': 'Copy',
  'textcopy.copied': '✓ Copied',
}
