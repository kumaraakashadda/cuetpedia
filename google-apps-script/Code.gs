/**
 * CUETPedia — subscriber capture into Google Sheets
 *
 * Free. No paid service, no API key, no token. Google Apps Script runs on
 * your own Google account at no cost.
 *
 * SETUP (about 3 minutes — the sheet already exists and is pinned below)
 * ----------------------------------------------------------------------
 * Target sheet: "CUETPedia Data"
 * https://docs.google.com/spreadsheets/d/1gbrOWcyIZsc_QlFa3MYKIgPPHoqD1tLr2kRO0WDeClc/edit
 *
 * 1. Open that sheet, then: Extensions -> Apps Script.
 * 2. Delete whatever is in Code.gs and paste this whole file in. Save.
 * 3. Deploy -> New deployment.
 *      Select type:  Web app
 *      Description:  CUETPedia subscribe
 *      Execute as:   Me
 *      Who has access: Anyone      <-- "Anyone", NOT "Anyone with Google account"
 *    Deploy, then authorise. Google warns the script is unverified because
 *    you just wrote it; that is expected — continue through it.
 * 4. Copy the Web app URL. It ends in /exec
 * 5. In public/index.html find:   SHEET_URL:''
 *    paste the URL between the quotes, then commit and push. Vercel
 *    redeploys on its own.
 *
 * Step 3's "Who has access: Anyone" is the one that people get wrong. The
 * website posts without a Google login, so anything stricter returns a
 * sign-in page instead of writing the row, and entries silently queue in
 * the visitor's browser instead of reaching the sheet.
 *
 * Header row is already in place. Every submission appends one row with
 * IST date and time. A repeat email updates its existing row rather than
 * adding a duplicate.
 *
 * TO TEST without the website: run testAppend() from the Apps Script editor.
 */

/* Aakash's CUETPedia Data sheet. Pinned by ID so this script writes to
   that exact spreadsheet whether it is bound to the sheet or standalone. */
var SPREADSHEET_ID = '1gbrOWcyIZsc_QlFa3MYKIgPPHoqD1tLr2kRO0WDeClc';
var SHEET_NAME = 'Sheet1';

var HEADERS = ['Date (IST)','Time (IST)','Name','Email','Email status',
  'Phone','Phone status','Topics','Language','Source','Result link','Timestamp (ISO)'];

function getSheet_() {
  var ss = book_();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#f1f3f4');
    sh.setFrozenRows(1);
    sh.setColumnWidth(3, 170);  // Name
    sh.setColumnWidth(4, 230);  // Email
    sh.setColumnWidth(8, 240);  // Topics
  } else {
    upgradeHeader_(sh);
  }
  return sh;
}

/* A sheet created before a column was added still carries the old header.
   Appending the new, wider row against it would silently shift every value
   right of the inserted column, so bring the header up to date first and
   move existing data across to match. Runs as a no-op once aligned. */
function upgradeHeader_(sh) {
  var width = sh.getLastColumn();
  if (width >= HEADERS.length) return;

  var have = sh.getRange(1, 1, 1, width).getValues()[0];
  for (var i = 0; i < HEADERS.length; i++) {
    if (String(have[i] || '') === HEADERS[i]) continue;

    /* HEADERS[i] is new at this position: open a gap for it so the
       columns already populated keep their own headings. */
    sh.insertColumnBefore(i + 1);
    sh.getRange(1, i + 1).setValue(HEADERS[i]);
    have.splice(i, 0, HEADERS[i]);
  }
  sh.getRange(1, 1, 1, HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#f1f3f4');
  sh.setFrozenRows(1);
}

/* topics arrives as an array from the site's own forms, but a hand-built
   or queued payload may send a single string. Coerce rather than throw:
   a malformed field should not cost us the whole record. */
function topicList_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Array]') {
    return v.filter(function (x) { return x !== null && x !== undefined && x !== ''; })
            .join(', ');
  }
  return String(v);
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* The spreadsheet this script writes to. */
function book_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var d = JSON.parse(raw);

    // light validation, so a stray request cannot pollute the sheet
    if (!d.email || String(d.email).indexOf('@') === -1) {
      return json_({ ok: false, error: 'email required' });
    }

    var now = new Date();
    var tz = 'Asia/Kolkata';
    var dateStr = Utilities.formatDate(now, tz, 'dd/MM/yyyy');
    var timeStr = Utilities.formatDate(now, tz, 'HH:mm:ss');

    var sh = getSheet_();

    // de-duplicate: if this email already exists, update that row instead
    // of appending a second one
    var existing = 0;
    if (sh.getLastRow() > 1) {
      var emails = sh.getRange(2, 4, sh.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < emails.length; i++) {
        if (String(emails[i][0]).toLowerCase() === String(d.email).toLowerCase()) {
          existing = i + 2;
          break;
        }
      }
    }

    var row = [
      dateStr,
      timeStr,
      d.name || '',
      d.email || '',
      d.emailState || 'unconfirmed',
      d.phone ? ("'+91 " + d.phone) : '',
      d.phoneState || 'not given',
      topicList_(d.topics),
      d.lang || 'en',
      d.source || 'cuetpedia.web',
      d.resultUrl || '',
      now.toISOString()
    ];

    if (existing) {
      sh.getRange(existing, 1, 1, row.length).setValues([row]);
      return json_({ ok: true, updated: true, row: existing });
    }
    sh.appendRow(row);
    return json_({ ok: true, appended: true, row: sh.getLastRow() });

  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  // lets you confirm the deployment is live by opening the /exec URL
  var sh = getSheet_();
  return json_({
    ok: true,
    service: 'CUETPedia subscribe endpoint',
    subscribers: Math.max(0, sh.getLastRow() - 1)
  });
}

function testAppend() {
  var res = doPost({ postData: { contents: JSON.stringify({
    name: 'Test Entry',
    email: 'test@example.com',
    emailState: 'pending',
    phone: '9876543210',
    phoneState: 'pending',
    topics: ['dates', 'cutoff'],
    lang: 'en',
    source: 'manual.test'
  })}});
  Logger.log(res.getContent());
}
