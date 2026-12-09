import { describe, it, before, after, beforeEach } from 'mocha';
import { expect } from 'chai';

/* global IITC */
/* eslint-disable no-unused-expressions */

import('../core/code/utils.js');

describe('IITC.utils.getURLParam', () => {
  beforeEach(() => {
    // Reset the window.location.search to a known state
    Object.defineProperty(window.location, 'search', {
      writable: true,
      value: '',
    });
  });

  it('should return an empty string if the parameter is not present in the URL', () => {
    window.location.search = '?foo=bar&baz=qux';
    expect(IITC.utils.getURLParam('hello')).to.equal('');
  });

  it('should return the value of the parameter if it is present in the URL', () => {
    window.location.search = '?foo=bar&param=hello&baz=qux';
    expect(IITC.utils.getURLParam('param')).to.equal('hello');
  });

  it('should decode the parameter value', () => {
    window.location.search = '?param=hello%20world';
    expect(IITC.utils.getURLParam('param')).to.equal('hello world');
  });

  it('should handle multiple occurrences of the same parameter', () => {
    window.location.search = '?param=value1&param=value2';
    expect(IITC.utils.getURLParam('param')).to.equal('value1');
  });

  it('should handle an empty parameter value', () => {
    window.location.search = '?param=';
    expect(IITC.utils.getURLParam('param')).to.equal('');
  });

  it('should handle a parameter without a value', () => {
    window.location.search = '?param';
    expect(IITC.utils.getURLParam('param')).to.equal('');
  });

  it('should handle a URL with no query string', () => {
    window.location.search = '';
    expect(IITC.utils.getURLParam('param')).to.equal('');
  });
});

describe('IITC.utils.getCookie', () => {
  beforeEach(() => {
    document.cookie = '';
  });

  it('should return undefined if the cookie is not present', () => {
    expect(IITC.utils.getCookie('nonexistent')).to.be.undefined;
  });

  it('should return the value of the cookie if it is present', () => {
    document.cookie = 'mycookie=value';
    expect(IITC.utils.getCookie('mycookie')).to.equal('value');
  });

  it('should handle multiple cookies', () => {
    document.cookie = 'cookie1=value1; cookie2=value2';
    expect(IITC.utils.getCookie('cookie1')).to.equal('value1');
    expect(IITC.utils.getCookie('cookie2')).to.equal('value2');
  });

  it('should handle cookies with special characters and percent-encoded values', () => {
    document.cookie = 'cookie=value%20with spaces';
    expect(IITC.utils.getCookie('cookie')).to.equal('value with spaces');
  });

  it('should handle cookies with empty values', () => {
    document.cookie = 'cookie=';
    expect(IITC.utils.getCookie('cookie')).to.equal('');
  });
});

describe('IITC.utils.setCookie', () => {
  beforeEach(() => {
    document.cookie = '';
  });

  it('should write a cookie with the specified name and value', () => {
    IITC.utils.setCookie('testcookie', 'testvalue');
    expect(document.cookie).to.include('testcookie=testvalue');
  });

  it('should set the cookie expiration date to 10 years from now', () => {
    IITC.utils.setCookie('testcookie', 'testvalue');
    const expirationDate = new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000).toUTCString();
    expect(document.cookie).to.include(`expires=${expirationDate}`);
  });

  it('should set the cookie path to /', () => {
    IITC.utils.setCookie('testcookie', 'testvalue');
    expect(document.cookie).to.include('path=/');
  });

  it('should overwrite an existing cookie with the same name', () => {
    IITC.utils.setCookie('testcookie', 'value1');
    IITC.utils.setCookie('testcookie', 'value2');
    expect(document.cookie).to.include('testcookie=value2');
  });
});

describe('IITC.utils.formatNumber', () => {
  it('should format a number with thousand separators', () => {
    expect(IITC.utils.formatNumber(1000)).to.equal('1\u2009000');
    expect(IITC.utils.formatNumber(12345)).to.equal('12\u2009345');
    expect(IITC.utils.formatNumber(123456789)).to.equal('123\u2009456\u2009789');
  });

  it('should handle negative numbers', () => {
    expect(IITC.utils.formatNumber(-1000)).to.equal('-1\u2009000');
    expect(IITC.utils.formatNumber(-12345)).to.equal('-12\u2009345');
    expect(IITC.utils.formatNumber(-123456789)).to.equal('-123\u2009456\u2009789');
  });

  it('should handle floating-point numbers', () => {
    expect(IITC.utils.formatNumber(1000.5)).to.equal('1\u2009000.5');
    expect(IITC.utils.formatNumber(12345.67)).to.equal('12\u2009345.67');
  });

  it('should handle zero', () => {
    expect(IITC.utils.formatNumber(0)).to.equal('0');
  });

  it('should handle non-numeric input', () => {
    expect(IITC.utils.formatNumber('abc')).to.equal('abc');
    expect(IITC.utils.formatNumber(null)).to.equal('');
    expect(IITC.utils.formatNumber(undefined)).to.equal('');
  });
});

describe('IITC.utils.zeroPad', () => {
  it('should pad a number with zeros to the desired length', () => {
    expect(IITC.utils.zeroPad(5, 3)).to.equal('005');
    expect(IITC.utils.zeroPad(42, 5)).to.equal('00042');
    expect(IITC.utils.zeroPad(1234, 6)).to.equal('001234');
  });

  it('should handle negative numbers', () => {
    expect(IITC.utils.zeroPad(-5, 2)).to.equal('-5');
  });

  it('should handle floating-point numbers', () => {
    expect(IITC.utils.zeroPad(5.67, 3)).to.equal('5.67');
  });

  it('should handle zero', () => {
    expect(IITC.utils.zeroPad(0, 3)).to.equal('000');
  });

  it('should handle non-numeric input', () => {
    expect(IITC.utils.zeroPad('abc', 3)).to.equal('abc');
  });

  it('should not add unnecessary zeros if the number is already longer than the desired length', () => {
    expect(IITC.utils.zeroPad(1234, 3)).to.equal('1234');
  });
});

describe('IITC.utils.unixTimeToString', () => {
  it('should return null when no timestamp is provided', () => {
    expect(IITC.utils.unixTimeToString(null)).to.be.null;
    expect(IITC.utils.unixTimeToString(undefined)).to.be.null;
  });

  it('should return the time in HH:mm:ss format when the timestamp is for today', () => {
    const now = new Date();
    const timestamp = now.getTime();
    const timeString = IITC.utils.unixTimeToString(timestamp);

    const timeFormatter = new Intl.DateTimeFormat('sv-SE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    const expectedTime = timeFormatter.format(now);
    expect(timeString).to.equal(expectedTime);
  });

  it('should return both date and time in YYYY-MM-DD HH:mm:ss format when full is true', () => {
    const testDate = new Date(2023, 10, 5, 14, 30, 45); // November 5, 2023, 14:30:45
    const timestamp = testDate.getTime();
    const dateTimeString = IITC.utils.unixTimeToString(timestamp, true);
    expect(dateTimeString).to.equal('2023-11-05 14:30:45');
  });

  it('should handle string timestamps', () => {
    const someOtherDay = new Date(2023, 10, 5, 14, 30, 45);
    const timestamp = someOtherDay.getTime();
    const dateString = IITC.utils.unixTimeToString(timestamp.toString());
    expect(dateString).to.equal('2023-11-05');
  });
});

describe('IITC.utils.unixTimeToDateTimeString', () => {
  it('should return null if time is undefined', () => {
    const result = IITC.utils.unixTimeToDateTimeString(undefined);
    expect(result).to.be.null;
  });

  it('should return null if time is 0', () => {
    const result = IITC.utils.unixTimeToDateTimeString(0);
    expect(result).to.be.null;
  });

  it('should return date and time in local timezone without milliseconds if millisecond is false', () => {
    const testDate = new Date(2023, 9, 15, 13, 45, 30); // October 15, 2023, 13:45:30
    const timestamp = testDate.getTime();
    const dateTimeString = IITC.utils.unixTimeToDateTimeString(timestamp, false);
    expect(dateTimeString).to.equal('2023-10-15 13:45:30');
  });

  it('should return date and time in local timezone with milliseconds if millisecond is true', () => {
    const testDate = new Date(2023, 9, 15, 13, 45, 30, 123); // October 15, 2023, 13:45:30.123
    const timestamp = testDate.getTime();
    const dateTimeString = IITC.utils.unixTimeToDateTimeString(timestamp, true);
    expect(dateTimeString).to.equal('2023-10-15 13:45:30.123');
  });

  it('should handle a timestamp provided as a string and return the correct date and time', () => {
    const testDate = new Date(2023, 5, 20, 8, 15, 45); // June 20, 2023, 08:15:45
    const timestamp = String(testDate.getTime());
    const dateTimeString = IITC.utils.unixTimeToDateTimeString(timestamp);
    expect(dateTimeString).to.equal('2023-06-20 08:15:45');
  });

  it('should return date and time without milliseconds when millisecond parameter is omitted', () => {
    const testDate = new Date(2024, 0, 1, 0, 0, 0); // January 1, 2024, 00:00:00
    const timestamp = testDate.getTime();
    const dateTimeString = IITC.utils.unixTimeToDateTimeString(timestamp);
    expect(dateTimeString).to.equal('2024-01-01 00:00:00');
  });
});

describe('IITC.utils.formatTimestamp', () => {
  it('should return only the time for a timestamp on the same day as now', () => {
    const time = new Date(2023, 9, 15, 0, 5).getTime();
    const now = new Date(2023, 9, 15, 23, 59).getTime();
    expect(IITC.utils.formatTimestamp(time, { now })).to.equal('00:05');
  });

  it('should put the date before the time for a timestamp on another day, even a minute before midnight', () => {
    const time = new Date(2023, 9, 14, 23, 59).getTime();
    const now = new Date(2023, 9, 15, 0, 0).getTime();
    expect(IITC.utils.formatTimestamp(time, { now })).to.equal('2023-10-14 23:59');
  });

  it('should take the timestamp and now as strings', () => {
    const time = new Date(2023, 9, 14, 8, 15).getTime();
    expect(IITC.utils.formatTimestamp(String(time), { now: String(time) })).to.equal('08:15');
    expect(IITC.utils.formatTimestamp(String(time), { now: String(time + 86400000) })).to.equal('2023-10-14 08:15');
  });

  it('should return the date alone with days precision', () => {
    const time = new Date(2023, 9, 14, 8, 15).getTime();
    expect(IITC.utils.formatTimestamp(time, { date: 'always', precision: 'days' })).to.equal('2023-10-14');
  });

  it('should separate zero-padded milliseconds with a dot', () => {
    const time = new Date(2023, 9, 14, 8, 15, 7, 12).getTime();
    expect(IITC.utils.formatTimestamp(time, { date: 'never', precision: 'milliseconds' })).to.equal('08:15:07.012');
  });

  it('should return null for a missing or invalid timestamp', () => {
    expect(IITC.utils.formatTimestamp(undefined)).to.be.null;
    expect(IITC.utils.formatTimestamp(0)).to.be.null;
    expect(IITC.utils.formatTimestamp('abc')).to.be.null;
  });

  it('should throw on an unknown option value and on days precision without the date', () => {
    expect(() => IITC.utils.formatTimestamp(Date.now(), { precision: 'days' })).to.throw(RangeError);
    expect(() => IITC.utils.formatTimestamp(Date.now(), { precision: 'hours' })).to.throw(RangeError);
  });
});

describe('IITC.utils.unixTimeToHHmm', () => {
  it('should return null if time is undefined', () => {
    const result = IITC.utils.unixTimeToHHmm(undefined);
    expect(result).to.be.null;
  });

  it('should return null if time is 0', () => {
    const result = IITC.utils.unixTimeToHHmm(0);
    expect(result).to.be.null;
  });

  it('should return time in HH:mm format for a valid UNIX timestamp', () => {
    const testDate = new Date(2023, 9, 15, 13, 5); // October 15, 2023, 13:05
    const timestamp = testDate.getTime();
    const timeString = IITC.utils.unixTimeToHHmm(timestamp);
    expect(timeString).to.equal('13:05');
  });

  it('should handle a timestamp as a string and return the correct time in HH:mm format', () => {
    const testDate = new Date(2023, 9, 15, 21, 45); // October 15, 2023, 21:45
    const timestamp = String(testDate.getTime());
    const timeString = IITC.utils.unixTimeToHHmm(timestamp);
    expect(timeString).to.equal('21:45');
  });
});

describe('IITC.utils.formatInterval', () => {
  it('should return only seconds if the interval is less than a minute', () => {
    const result = IITC.utils.formatInterval(45); // 45 seconds
    expect(result).to.equal('45s');
  });

  it('should include days, hours, minutes, and seconds if interval is long enough', () => {
    const result = IITC.utils.formatInterval(1 * 86400 + 1 * 3600 + 1 * 60 + 1); // 1 day, 1 hour, 1 minute, 1 second
    expect(result).to.equal('1d 1h 1m 1s');
  });

  it('should limit the number of terms to maxTerms', () => {
    const result = IITC.utils.formatInterval(1 * 86400 + 1 * 3600 + 1 * 60 + 1, 2); // 1 day, 1 hour (limit 2 terms)
    expect(result).to.equal('1d 1h');
  });

  it('should return "0s" for an interval of 0 seconds', () => {
    const result = IITC.utils.formatInterval(0);
    expect(result).to.equal('0s');
  });

  it('should handle an interval with only full days', () => {
    const result = IITC.utils.formatInterval(2 * 86400); // 2 days
    expect(result).to.equal('2d');
  });

  it('should handle an interval with only full hours', () => {
    const result = IITC.utils.formatInterval(2 * 3600); // 2 hours
    expect(result).to.equal('2h');
  });

  it('should handle an interval with only full minutes', () => {
    const result = IITC.utils.formatInterval(2 * 60); // 2 minutes
    expect(result).to.equal('2m');
  });
});

describe('IITC.utils.formatDistance', () => {
  it('should format distance in meters for values below 10 000', () => {
    const result = IITC.utils.formatDistance(500); // 500 meters
    expect(result).to.equal('500m');
  });

  it('should round distance to the nearest meter if below 10 000', () => {
    const result = IITC.utils.formatDistance(999.6); // rounded to 1000 meters
    expect(result).to.equal('1\u2009000m');
  });

  it('should format distance in kilometers with two decimal places if above 10 000 meters', () => {
    const result = IITC.utils.formatDistance(12345); // 12.35 kilometers
    expect(result).to.equal('12km');
  });

  it('should format exactly 10 kilometers, not 10 000 meters', () => {
    const result = IITC.utils.formatDistance(10000); // 10 000 meters
    expect(result).to.equal('10km');
  });

  it('should format large distances in kilometers with two decimal places', () => {
    const result = IITC.utils.formatDistance(987654); // 987.65 kilometers
    expect(result).to.equal('988km');
  });

  it('should handle zero distance as "0m"', () => {
    const result = IITC.utils.formatDistance(0);
    expect(result).to.equal('0m');
  });

  it('should handle negative distances correctly', () => {
    const result = IITC.utils.formatDistance(-500); // -500 meters
    expect(result).to.equal('-500m');
  });
});

describe('IITC.utils.formatAgo', () => {
  const now = Date.now();

  describe('Basic functionality', () => {
    it('should return "0s" when there is no time difference and seconds are enabled', () => {
      expect(IITC.utils.formatAgo(now, now, { showSeconds: true })).to.equal('0s');
    });

    it('should return "0m" when time difference is negative and seconds are disabled', () => {
      const futureTime = now + 1000;
      expect(IITC.utils.formatAgo(futureTime, now)).to.equal('0m');
    });
  });

  describe('Complex scenarios', () => {
    it('should not show seconds if seconds are disabled', () => {
      const time = now - 45 * 1000; // 45 seconds ago
      expect(IITC.utils.formatAgo(time, now)).to.equal('0m');
    });

    it('should return only minutes if time difference is less than an hour', () => {
      const time = now - 5 * 60 * 1000; // 5 minutes ago
      expect(IITC.utils.formatAgo(time, now)).to.equal('5m');
    });

    it('should handle all units enabled', () => {
      const time = now - (2 * 86400 + 5 * 3600 + 30 * 60 + 15) * 1000; // 2 days, 5 hours, 30 minutes, and 15 seconds ago
      expect(IITC.utils.formatAgo(time, now, { showSeconds: true })).to.equal('2d 5h 30m 15s');
    });
  });
});

describe('IITC.utils.escapeJS', () => {
  it('should escape double quotes in the string', () => {
    const result = IITC.utils.escapeJS('Hello "World"');
    expect(result).to.equal('Hello \\"World\\"');
  });

  it('should escape single quotes in the string', () => {
    const result = IITC.utils.escapeJS("It's a test");
    expect(result).to.equal("It\\'s a test");
  });

  it('should escape backslashes in the string', () => {
    const result = IITC.utils.escapeJS('Back\\slash');
    expect(result).to.equal('Back\\\\slash');
  });

  it('should escape a mix of special characters in the string', () => {
    const result = IITC.utils.escapeJS('He said, "It\'s \\awesome!"');
    expect(result).to.equal('He said, \\"It\\\'s \\\\awesome!\\"');
  });

  it('should handle an empty string', () => {
    const result = IITC.utils.escapeJS('');
    expect(result).to.equal('');
  });

  it('should return the same string if no special characters are present', () => {
    const result = IITC.utils.escapeJS('Just a regular string');
    expect(result).to.equal('Just a regular string');
  });

  it('should treat non-string inputs as strings', () => {
    const result = IITC.utils.escapeJS(12345);
    expect(result).to.equal('12345');
  });
});

describe('IITC.utils.escapeHtml', () => {
  it('should escape HTML tags correctly', () => {
    const result = IITC.utils.escapeHtml('<div>Hello</div>');
    expect(result).to.equal('&lt;div&gt;Hello&lt;/div&gt;');
  });

  it('should escape script tags', () => {
    const result = IITC.utils.escapeHtml('<script>alert("XSS")</script>');
    expect(result).to.equal('&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  });

  it('should escape ampersands', () => {
    const result = IITC.utils.escapeHtml('Tom & Jerry');
    expect(result).to.equal('Tom &amp; Jerry');
  });

  it('should escape double quotes', () => {
    const result = IITC.utils.escapeHtml('"Hello"');
    expect(result).to.equal('&quot;Hello&quot;');
  });

  it('should escape single quotes', () => {
    const result = IITC.utils.escapeHtml("'Hello'");
    expect(result).to.equal('&#39;Hello&#39;');
  });

  it('should escape greater than and less than symbols', () => {
    const result = IITC.utils.escapeHtml('5 > 3 && 3 < 5');
    expect(result).to.equal('5 &gt; 3 &amp;&amp; 3 &lt; 5');
  });

  it('should return the same string if there are no special characters', () => {
    const result = IITC.utils.escapeHtml('No special chars');
    expect(result).to.equal('No special chars');
  });

  it('escapes a number as its string', () => {
    expect(IITC.utils.escapeHtml(1000)).to.equal('1000');
  });

  it('should preserve allowed tags when provided', () => {
    const result = IITC.utils.escapeHtml('<b>Bold</b> and <script>alert("XSS")</script>', ['b']);
    expect(result).to.equal('<b>Bold</b> and &lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  });

  it('should preserve multiple allowed tags', () => {
    const result = IITC.utils.escapeHtml('<b>Bold</b>, <i>Italic</i>, and <script>alert("XSS")</script>', ['b', 'i']);
    expect(result).to.equal('<b>Bold</b>, <i>Italic</i>, and &lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  });

  it('should preserve self-closing tags like <hr>', () => {
    const result = IITC.utils.escapeHtml('Text <hr> and <script>alert("XSS")</script>', ['hr']);
    expect(result).to.equal('Text <hr> and &lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  });

  it('should preserve closing tags correctly', () => {
    const result = IITC.utils.escapeHtml('<strong>Strong</strong> and <div>unsafe</div>', ['strong']);
    expect(result).to.equal('<strong>Strong</strong> and &lt;div&gt;unsafe&lt;/div&gt;');
  });

  it('should preserve allowed tags with class attribute', () => {
    const result = IITC.utils.escapeHtml('<span class="nickname">player</span>', ['span']);
    expect(result).to.equal('<span class="nickname">player</span>');
  });

  it('should preserve allowed tags with multiple classes', () => {
    const result = IITC.utils.escapeHtml('<mark class="nickname help">text</mark>', ['mark']);
    expect(result).to.equal('<mark class="nickname help">text</mark>');
  });

  it('should escape non-allowed tags even with class attribute', () => {
    const result = IITC.utils.escapeHtml('<div class="evil">text</div>', ['span']);
    expect(result).to.equal('&lt;div class=&quot;evil&quot;&gt;text&lt;/div&gt;');
  });

  it('should escape style attribute on allowed tags', () => {
    const result = IITC.utils.escapeHtml('<span style="color:red">text</span>', ['span']);
    expect(result).to.equal('&lt;span style=&quot;color:red&quot;&gt;text</span>');
  });

  it('should escape event handler attributes on allowed tags', () => {
    const result = IITC.utils.escapeHtml('<span onclick="alert(1)">text</span>', ['span']);
    expect(result).to.equal('&lt;span onclick=&quot;alert(1)&quot;&gt;text</span>');
  });

  it('should preserve allowed tag without attributes alongside one with class', () => {
    const result = IITC.utils.escapeHtml('<b>bold</b> <span class="nick">player</span>', ['b', 'span']);
    expect(result).to.equal('<b>bold</b> <span class="nick">player</span>');
  });
});

describe('IITC.utils.prettyEnergy', () => {
  it('should return the energy value as is if it is less than 1000', () => {
    const result = IITC.utils.prettyEnergy(500);
    expect(result).to.equal(500);
  });

  it('should format energy as is if it is exactly 1000', () => {
    const result = IITC.utils.prettyEnergy(1000);
    expect(result).to.equal(1000);
  });

  it('should round and format energy in 2 k if it is greater than 1000', () => {
    const result = IITC.utils.prettyEnergy(1500);
    expect(result).to.equal('2k');
  });

  it('should round energy to the nearest 2 k', () => {
    const result = IITC.utils.prettyEnergy(2499);
    expect(result).to.equal('2k');
  });

  it('should handle very large energy values correctly', () => {
    const result = IITC.utils.prettyEnergy(1234567);
    expect(result).to.equal('1235k');
  });

  it('should return 0 for energy value of 0', () => {
    const result = IITC.utils.prettyEnergy(0);
    expect(result).to.equal(0);
  });

  it('should handle negative energy values without formatting to thousands', () => {
    const result = IITC.utils.prettyEnergy(-500);
    expect(result).to.equal(-500);
  });
});

describe('IITC.utils.uniqueArray', () => {
  it('should remove duplicate numbers', () => {
    const result = IITC.utils.uniqueArray([1, 2, 2, 3, 4, 4, 5]);
    expect(result).to.deep.equal([1, 2, 3, 4, 5]);
  });

  it('should return the same array if there are no duplicates', () => {
    const result = IITC.utils.uniqueArray([1, 2, 3, 4, 5]);
    expect(result).to.deep.equal([1, 2, 3, 4, 5]);
  });

  it('should handle an array with all identical elements', () => {
    const result = IITC.utils.uniqueArray([1, 1, 1, 1]);
    expect(result).to.deep.equal([1]);
  });

  it('should return an empty array if input is empty', () => {
    const result = IITC.utils.uniqueArray([]);
    expect(result).to.deep.equal([]);
  });
});

describe('IITC.utils.genFourColumnTable', () => {
  it('should generate an empty string for an empty array', () => {
    const result = IITC.utils.genFourColumnTable([]);
    expect(result).to.equal('');
  });

  it('should generate a single row with two data cells for one block', () => {
    const blocks = [['Header1', 'Data1', 'Tooltip1']];
    const result = IITC.utils.genFourColumnTable(blocks);
    const check = `<tr><td data-popover="Tooltip1">Data1</td><th data-popover="Tooltip1" tabindex="0">Header1</th><td></td><td></td></tr>`;
    expect(result).to.equal(check);
  });

  it('should generate a table with two rows for two blocks', () => {
    const blocks = [
      ['Header1', 'Data1', 'Tooltip1'],
      ['Header2', 'Data2', 'Tooltip2'],
    ];
    const result = IITC.utils.genFourColumnTable(blocks);
    const check =
      `` +
      `<tr>` +
      `<td data-popover="Tooltip1">Data1</td>` +
      `<th data-popover="Tooltip1" tabindex="0">Header1</th>` +
      `<th data-popover="Tooltip2" tabindex="0">Header2</th>` +
      `<td data-popover="Tooltip2">Data2</td>` +
      `</tr>`;
    expect(result).to.equal(check);
  });

  it('should correctly handle an array with an odd number of blocks by adding empty cells at the end', () => {
    const blocks = [
      ['Header1', 'Data1', 'Tooltip1'],
      ['Header2', 'Data2', 'Tooltip2'],
      ['Header3', 'Data3', 'Tooltip3'],
    ];
    const result = IITC.utils.genFourColumnTable(blocks);
    const check =
      `` +
      `<tr>` +
      `<td data-popover="Tooltip1">Data1</td>` +
      `<th data-popover="Tooltip1" tabindex="0">Header1</th>` +
      `<th data-popover="Tooltip2" tabindex="0">Header2</th>` +
      `<td data-popover="Tooltip2">Data2</td>` +
      `</tr>` +
      `<tr>` +
      `<td data-popover="Tooltip3">Data3</td>` +
      `<th data-popover="Tooltip3" tabindex="0">Header3</th>` +
      `<td></td>` +
      `<td></td>` +
      `</tr>`;
    expect(result).to.equal(check);
  });

  it('should handle missing title gracefully', () => {
    const blocks = [
      ['Header1', 'Data1'],
      ['Header2', 'Data2'],
    ];
    const result = IITC.utils.genFourColumnTable(blocks);
    const check = `<tr><td>Data1</td><th>Header1</th><th>Header2</th><td>Data2</td></tr>`;
    expect(result).to.equal(check);
  });
});

describe('IITC.utils.textToTable', () => {
  it('should return text with BR instead of \\n if no tabs are present', () => {
    const text = 'Line1\nLine2\nLine3';
    const result = IITC.utils.textToTable(text);
    expect(result).to.equal('Line1<br>Line2<br>Line3');
  });

  it('should create a table with one row and two columns for a single tab-separated line', () => {
    const text = 'Cell1\tCell2';
    const result = IITC.utils.textToTable(text);
    const check = `<table><tr><td>Cell1</td><td>Cell2</td></tr></table>`;
    expect(result).to.equal(check);
  });

  it('should create a table with multiple rows and columns for text with multiple lines and tabs', () => {
    const text = 'R1C1\tR1C2\nR2C1\tR2C2\nR3C1\tR3C2';
    const result = IITC.utils.textToTable(text);
    const check = `<table><tr><td>R1C1</td><td>R1C2</td></tr><tr><td>R2C1</td><td>R2C2</td></tr><tr><td>R3C1</td><td>R3C2</td></tr></table>`;
    expect(result).to.equal(check);
  });

  it('should add colspan to rows with fewer columns than the longest row', () => {
    const text = 'R1C1\tR1C2\tR1C3\nR2C1\tR2C2\nR3C1';
    const result = IITC.utils.textToTable(text);
    const check =
      `<table>` +
      `<tr><td>R1C1</td><td>R1C2</td><td>R1C3</td></tr>` +
      `<tr><td colspan="2">R2C1</td><td>R2C2</td></tr>` +
      `<tr><td colspan="3">R3C1</td></tr>` +
      `</table>`;
    expect(result).to.equal(check);
  });

  it('should escape HTML without tabs too, except for the allowed tags', () => {
    const result = IITC.utils.textToTable('<b>bold</b>\n<img src=x onerror=alert(1)>');
    expect(result).to.equal('<b>bold</b><br>&lt;img src=x onerror=alert(1)&gt;');
  });

  it('should keep only the given tags, and none for an empty list', () => {
    expect(IITC.utils.textToTable('<b>bold</b> <i>it</i>', ['i'])).to.equal('&lt;b&gt;bold&lt;/b&gt; <i>it</i>');
    const check = '<table><tr><td>&lt;b&gt;bold&lt;/b&gt;</td><td>&lt;i&gt;it&lt;/i&gt;</td></tr></table>';
    expect(IITC.utils.textToTable('<b>bold</b>\t<i>it</i>', [])).to.equal(check);
  });

  it('should convert values that are not strings, as alert() does for its argument', () => {
    expect(IITC.utils.textToTable(1)).to.equal('1');
    expect(IITC.utils.textToTable(['hello'])).to.equal('hello');
    expect(IITC.utils.textToTable(null)).to.equal('');
    expect(IITC.utils.textToTable(undefined)).to.equal('');
  });

  it('should handle empty input text as is', () => {
    const text = '';
    const result = IITC.utils.textToTable(text);
    expect(result).to.equal('');
  });

  it('should escape HTML special characters within cells', () => {
    const text = 'Cell1\tCell<2>\nCell&3\tCell"4"';
    const result = IITC.utils.textToTable(text);
    const check = `<table><tr><td>Cell1</td><td>Cell&lt;2&gt;</td></tr><tr><td>Cell&amp;3</td><td>Cell&quot;4&quot;</td></tr></table>`;
    expect(result).to.equal(check);
  });
});

describe('IITC.utils.clamp', () => {
  it('should return the value itself if it is within the range', () => {
    const result = IITC.utils.clamp(5, 10, -10);
    expect(result).to.equal(5);
  });

  it('should clamp the value to the maximum if it exceeds the maximum', () => {
    const result = IITC.utils.clamp(15, 10, -10);
    expect(result).to.equal(10);
  });

  it('should clamp the value to the minimum if it is below the minimum', () => {
    const result = IITC.utils.clamp(-15, 10, -10);
    expect(result).to.equal(-10);
  });

  it('should clamp to 0 if the maximum and minimum are both 0', () => {
    const result = IITC.utils.clamp(5, 0, 0);
    expect(result).to.equal(0);
  });

  it('should handle negative maximum and minimum values', () => {
    const result = IITC.utils.clamp(-5, -2, -10);
    expect(result).to.equal(-5);
  });
});

describe('IITC.utils.getTeamId', () => {
  before(() => {
    window.TEAM_CODENAMES = ['NEUTRAL', 'RESISTANCE', 'ENLIGHTENED', 'MACHINA'];
    window.TEAM_CODES = ['N', 'R', 'E', 'M'];
    window.TEAM_NONE = 0;
  });

  describe('string input', () => {
    it('should return correct ID for valid team names from TEAM_CODENAMES', () => {
      expect(IITC.utils.getTeamId('NEUTRAL')).to.equal(0);
      expect(IITC.utils.getTeamId('RESISTANCE')).to.equal(1);
      expect(IITC.utils.getTeamId('ENLIGHTENED')).to.equal(2);
      expect(IITC.utils.getTeamId('MACHINA')).to.equal(3);
    });

    it('should return correct ID for valid team codes from TEAM_CODES', () => {
      expect(IITC.utils.getTeamId('N')).to.equal(0);
      expect(IITC.utils.getTeamId('R')).to.equal(1);
      expect(IITC.utils.getTeamId('E')).to.equal(2);
      expect(IITC.utils.getTeamId('M')).to.equal(3);
    });

    it('should be case sensitive', () => {
      expect(IITC.utils.getTeamId('resistance')).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId('Resistance')).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId('r')).to.equal(window.TEAM_NONE);
    });

    it('should return TEAM_NONE for invalid team names or codes', () => {
      expect(IITC.utils.getTeamId('ALIENS')).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId('X')).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId('')).to.equal(window.TEAM_NONE);
    });
  });

  describe('object input', () => {
    it('should return correct ID for objects with valid team names', () => {
      expect(IITC.utils.getTeamId({ team: 'NEUTRAL' })).to.equal(0);
      expect(IITC.utils.getTeamId({ team: 'RESISTANCE' })).to.equal(1);
      expect(IITC.utils.getTeamId({ team: 'ENLIGHTENED' })).to.equal(2);
      expect(IITC.utils.getTeamId({ team: 'MACHINA' })).to.equal(3);
    });

    it('should return correct ID for objects with valid team codes', () => {
      expect(IITC.utils.getTeamId({ team: 'N' })).to.equal(0);
      expect(IITC.utils.getTeamId({ team: 'R' })).to.equal(1);
      expect(IITC.utils.getTeamId({ team: 'E' })).to.equal(2);
      expect(IITC.utils.getTeamId({ team: 'M' })).to.equal(3);
    });

    it('should return TEAM_NONE for objects with invalid team property values', () => {
      expect(IITC.utils.getTeamId({ team: 'ALIENS' })).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId({ team: 'X' })).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId({ team: '' })).to.equal(window.TEAM_NONE);
    });
  });

  describe('error handling', () => {
    it('should return TEAM_NONE for null/undefined input', () => {
      expect(IITC.utils.getTeamId(null)).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId(undefined)).to.equal(window.TEAM_NONE);
    });

    it('should return TEAM_NONE for objects without team property', () => {
      expect(IITC.utils.getTeamId({})).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId({ notTeam: 'RESISTANCE' })).to.equal(window.TEAM_NONE);
    });

    it('should return TEAM_NONE for objects with null/undefined team property', () => {
      expect(IITC.utils.getTeamId({ team: null })).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId({ team: undefined })).to.equal(window.TEAM_NONE);
    });

    it('should return TEAM_NONE for non-string/non-object inputs', () => {
      expect(IITC.utils.getTeamId(123)).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId(true)).to.equal(window.TEAM_NONE);
      expect(IITC.utils.getTeamId([])).to.equal(window.TEAM_NONE);
    });
  });
});

describe('IITC.utils._isVisible', () => {
  it('returns false for a null or missing element', () => {
    expect(IITC.utils._isVisible(null)).to.be.false;
    expect(IITC.utils._isVisible(undefined)).to.be.false;
  });

  it('returns false for an element that occupies no layout space', () => {
    const el = document.createElement('div');
    expect(IITC.utils._isVisible(el)).to.be.false;
  });

  it('returns true when the element has a non-zero offset width', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'offsetWidth', { value: 100, configurable: true });
    expect(IITC.utils._isVisible(el)).to.be.true;
  });

  it('returns true when the element has a non-zero offset height', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'offsetHeight', { value: 20, configurable: true });
    expect(IITC.utils._isVisible(el)).to.be.true;
  });

  it('returns true when the element reports client rects', () => {
    const el = document.createElement('div');
    el.getClientRects = () => [{ width: 10, height: 10 }];
    expect(IITC.utils._isVisible(el)).to.be.true;
  });
});

// navigator is a getter-only own property of globalThis in Node, so swap the whole object
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function setUserAgent(userAgent) {
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
}

const UA = {
  androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  ipadMobileMode: 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Safari/605.1.15',
  ipod: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

describe('IITC.utils.isSmartphone', () => {
  beforeEach(() => {
    window.location.search = '';
    setUserAgent(UA.desktop);
  });

  after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  });

  it('honours the vp parameter over the user agent', () => {
    window.location.search = '?vp=m';
    expect(IITC.utils.isSmartphone()).to.be.true;

    window.location.search = '?vp=f';
    setUserAgent(UA.androidPhone);
    expect(IITC.utils.isSmartphone()).to.be.false;
  });

  it('falls back to the user agent when vp is absent or unrecognised', () => {
    setUserAgent(UA.androidPhone);

    window.location.search = '?foo=bar';
    expect(IITC.utils.isSmartphone()).to.be.true;

    window.location.search = '?vp=x';
    expect(IITC.utils.isSmartphone()).to.be.true;
  });

  it('detects Android phones and iOS devices', () => {
    [UA.androidPhone, UA.iphone, UA.ipadMobileMode, UA.ipod].forEach((ua) => {
      setUserAgent(ua);
      expect(IITC.utils.isSmartphone(), ua).to.be.true;
    });
  });

  it('ignores Android tablets, iPads and desktop browsers', () => {
    [UA.androidTablet, UA.ipad, UA.desktop].forEach((ua) => {
      setUserAgent(ua);
      expect(IITC.utils.isSmartphone(), ua).to.be.false;
    });
  });

  it('matches Android case-sensitively and iOS case-insensitively', () => {
    setUserAgent('mozilla/5.0 (linux; android 14; pixel 8) chrome/120.0.0.0 mobile safari/537.36');
    expect(IITC.utils.isSmartphone()).to.be.false;

    setUserAgent('mozilla/5.0 (iphone; cpu iphone os 17_0 like mac os x) applewebkit/605.1.15');
    expect(IITC.utils.isSmartphone()).to.be.true;
  });

  it('returns a boolean rather than a regex match result', () => {
    setUserAgent(UA.androidPhone);
    expect(IITC.utils.isSmartphone()).to.be.a('boolean');

    setUserAgent(UA.desktop);
    expect(IITC.utils.isSmartphone()).to.be.a('boolean');
  });
});

describe('IITC.utils.isSystemPlayer', () => {
  it('recognises the system accounts', () => {
    expect(IITC.utils.isSystemPlayer('__ADA__')).to.be.true;
    expect(IITC.utils.isSystemPlayer('__JARVIS__')).to.be.true;
    expect(IITC.utils.isSystemPlayer('__MACHINA__')).to.be.true;
  });

  it('rejects regular names, near matches and missing input', () => {
    ['someplayer', 'ADA', '__ada__', '__Jarvis__', '__ADA', 'ADA__', '___ADA___', 'x__ADA__', '__NIANTIC__', '', null, undefined].forEach((name) => {
      expect(IITC.utils.isSystemPlayer(name), String(name)).to.be.false;
    });
  });
});

describe('legacy aliases for the moved environment and player helpers', () => {
  it('keeps the legacy globals pointing at their IITC.utils counterparts', () => {
    expect(window.isSmartphone).to.equal(IITC.utils.isSmartphone);
    expect(window.isSystemPlayer).to.equal(IITC.utils.isSystemPlayer);
  });

  it('syncs an assignment to the legacy global back into the namespace', () => {
    const original = IITC.utils.isSmartphone;
    const replacement = () => true;

    window.isSmartphone = replacement;
    expect(IITC.utils.isSmartphone).to.equal(replacement);

    IITC.utils.isSmartphone = original;
    expect(window.isSmartphone).to.equal(original);
  });
});
