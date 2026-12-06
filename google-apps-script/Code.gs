/**
 * CUETPedia — subscriber capture into Google Sheets
 *
 * Free. No paid service, no API key, no token. Google Apps Script runs on
 * your own Google account at no cost.
 *
 * SETUP (about 4 minutes)
 * ----------------------------------------------------------------------
 * 1. Create a new Google Sheet. Name it e.g. "CUETPedia Subscribers".
 * 2. In that sheet: Extensions -> Apps Script.
 * 3. Delete whatever is in Code.gs and paste this whole file in.
 * 4. Click Save.
 * 5. Click Deploy -> New deployment.
 *      Select type:  Web app
 *      Description:  CUETPedia subscribe
 *      Execute as:   Me
 *      Who has access: Anyone            <-- must be "Anyone", not "Anyone with Google account"
 *    Click Deploy. Authorise when prompted (it will warn the script is
 *    unverified because you just wrote it — that is expected; continue).
 * 6. Copy the Web app URL. It ends in /exec
 * 7. In public/index.html find:   SHEET_URL:''
 *    and paste the URL between the quotes. Redeploy the site.
 *
 * The sheet gets a header row automatically on the first submission.
 * Every later submission appends one row with IST date and time.
 *
 * TO TEST without the website: run testAppend() from the Apps Script editor.
 */

var SHEET_NAME = 'Subscribers';

var HEADERS = [
  'Date (IST)', 'Time (IST)', 'Name', 'Email', 'Email status',
  'Phone', 'Phone status', 'Topics', 'Language', 'Source', 'Timestamp (ISO)'
];

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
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
  }
  return sh;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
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
      (d.topics || []).join(', '),
      d.lang || 'en',
      d.source || 'cuetpedia.web',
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
