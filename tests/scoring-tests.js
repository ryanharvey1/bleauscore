"use strict";
// Each test gets `site`: the window of the real index.html, so these run the code that is published.

function check(ok, message) { if (!ok) throw new Error(message); }
function equal(actual, expected, what) {
  check(actual === expected, what + ": expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
}

// Four made-up days of steady, good weather; `change(row, i)` edits hour i. Day 4 (hours 72-95) is scored.
var MADE_UP_DAYS = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04"];
function madeUp(change) {
  var h = { time: [], temperature_2m: [], relative_humidity_2m: [], dew_point_2m: [], precipitation: [], cloud_cover: [], wind_speed_10m: [] };
  for (var i = 0; i < 96; i++) {
    var r = { temp: 10, rh: 60, dew: 3, rain: 0, cloud: 20, wind: 10 };
    if (change) change(r, i);
    h.time.push(MADE_UP_DAYS[Math.floor(i / 24)] + "T" + (i % 24 < 10 ? "0" : "") + (i % 24) + ":00");
    h.temperature_2m.push(r.temp); h.relative_humidity_2m.push(r.rh); h.dew_point_2m.push(r.dew);
    h.precipitation.push(r.rain); h.cloud_cover.push(r.cloud); h.wind_speed_10m.push(r.wind);
  }
  return { hourly: h };
}
function score(site, data, date) {
  return site.scoreDay(site.buildRows(data), date || MADE_UP_DAYS[3], site.buildRows(data, true));
}
function realDay(site, date) { return score(site, WEATHER[date], date); }

var TESTS = [
  // ---- real days ----
  ["26 Dec 2026: mist left puddles without any rain, so it must be a no-go", function (site) {
    var d = realDay(site, "2026-12-26");
    equal(d.rain48, 0, "rain in 48 h");
    equal(d.verdict.kind, "nogo", "verdict");
    equal(d.verdict.key, "mist", "reason");
  }],
  ["27 Nov 2026: 7 mm of rain the day before still rules it out, with no rain in the last 24 h", function (site) {
    var d = realDay(site, "2026-11-27");
    equal(d.rain24, 0, "rain in 24 h");
    equal(d.soaked, true, "soaked");
    equal(d.verdict.kind, "nogo", "verdict");
  }],
  ["4 Feb 2026: the day after 10 mm of winter rain is a no-go, even with a dry afternoon", function (site) {
    var d = realDay(site, "2026-02-04");
    equal(d.verdict.kind, "nogo", "verdict");
    equal(d.soaked, true, "soaked");
  }],
  ["8 Oct 2026: 15 mm overnight rules out the next day, but warm dry air has dried the rock by 18:00", function (site) {
    var d = realDay(site, "2026-10-08");
    equal(d.verdict.kind, "nogo", "verdict");
    equal(d.climb.filter(function (h) { return h.hour === 16; })[0].damp, true, "16:00 damp");
    equal(d.climb.filter(function (h) { return h.hour === 18; })[0].damp, false, "18:00 damp");
  }],
  ["18 Mar 2026: a cool, dry day is a clear GO", function (site) {
    var d = realDay(site, "2026-03-18");
    equal(d.verdict.kind, "go", "verdict");
    equal(d.borderline, false, "borderline");
    check(d.stars >= 4.5, "score should be at least 4.5, got " + d.stars);
  }],
  ["14 Nov 2026: a damp morning does not sink a dry afternoon", function (site) {
    var d = realDay(site, "2026-11-14");
    equal(d.climb[0].damp, true, "09:00 damp");
    equal(d.dampHours, 0, "damp hours in the window");
    equal(d.verdict.kind, "go", "verdict");
  }],
  ["20 Jan 2026: a GO that only just escapes a no-go is marked borderline", function (site) {
    var d = realDay(site, "2026-01-20");
    equal(d.verdict.kind, "go", "verdict");
    equal(d.borderline, true, "borderline");
  }],

  // ---- made-up weather, one rule at a time ----
  ["Steady good weather is a GO and not borderline", function (site) {
    var d = score(site, madeUp());
    equal(d.verdict.kind, "go", "verdict");
    equal(d.borderline, false, "borderline");
  }],
  ["More than 0.5 mm in the last 12 h is a no-go; 0.3 mm is not", function (site) {
    var rainAt8 = function (mm) { return madeUp(function (r, i) { if (i === 80) r.rain = mm; }); };
    equal(score(site, rainAt8(0.6)).verdict.key, "damp", "0.6 mm");
    check(score(site, rainAt8(0.3)).verdict.kind !== "nogo", "0.3 mm should not be a no-go");
  }],
  ["Heavy rain keeps the rock wet past 12 h in damp air, but not in dry air", function (site) {
    var rainThen = function (rh, dew) { return madeUp(function (r, i) { r.rh = rh; r.dew = dew; if (i === 66) r.rain = 10; }); };
    // Rain at 18:00 the evening before, so from 06:00 the 12-hour rule no longer applies.
    equal(score(site, rainThen(92, 8.8)).soaked, true, "soaked at 92% humidity");
    equal(score(site, rainThen(50, 0)).soaked, false, "soaked at 50% humidity");
  }],
  ["Heavier rain takes longer to dry; light rain is not affected", function (site) {
    // Hours from the end of the rain until the rock is dry, in the same cool weather.
    var hoursWet = function (mm) {
      return site.buildRows(madeUp(function (r, i) { r.rh = 80; r.dew = 6.7; if (i === 10) r.rain = mm; }))
        .filter(function (r) { return r.soak > site.RAIN.wet; }).length;
    };
    var light = hoursWet(1), heavy = hoursWet(10), storm = hoursWet(30);
    check(heavy >= light * 2, "10 mm should take at least twice as long as 1 mm, got " + heavy + " h and " + light + " h");
    check(storm > heavy, "30 mm should take longer than 10 mm, got " + storm + " h and " + heavy + " h");
    check(hoursWet(200) === storm, "the rock holds no more than " + site.RAIN.max + " mm");
    equal(site.nextSoak(0, 0.8, 10, 100), 0.8, "0.8 mm soaks in whole");
  }],
  ["The forecast request goes back far enough for slow drying", function (site) {
    var days = +/past_days=(\d+)/.exec(site.apiUrl(site.SECTORS[0]))[1];
    check(days >= 7, "should load at least 7 past days, got " + days);
  }],
  ["A night of mist wets the rock; the same night at 90% does not", function (site) {
    var night = function (rh, dew) { return madeUp(function (r, i) { r.rh = 88; r.dew = 8.1; if (i >= 60 && i < 81) { r.rh = rh; r.dew = dew; } }); };
    var misty = site.buildRows(night(98, 9.7)), clear = site.buildRows(night(90, 8.4));
    check(misty[81].film > site.MIST.wet, "film after mist should be over " + site.MIST.wet + ", got " + misty[81].film);
    equal(clear[81].film, 0, "film after a 90% night");
  }],
  ["The best window avoids damp hours, even when a damp hour scores higher", function (site) {
    // A freezing, overcast morning that is dry, then rain at noon and an afternoon that is mild and clear but wet.
    var d = score(site, madeUp(function (r, i) {
      if (i < 84) { r.temp = -1; r.dew = -8; r.cloud = 100; }
      if (i === 84) r.rain = 2;
    }));
    var wetHour = d.climb[d.climb.length - 1];
    check(wetHour.damp && wetHour.score > d.bestWindow[0].score, "the test needs a damp hour that outscores the dry ones");
    equal(d.dampHours, 0, "damp hours in the window");
    check(d.bestWindow[2].hour < 12, "window should end before the rain at noon, got " + d.bestWindow[2].timeStr);
    equal(d.best.damp, false, "peak hour damp");
  }],
  ["Rain in every climbing hour is a no-go", function (site) {
    equal(score(site, madeUp(function (r, i) { if (i >= 72) r.rain = 1; })).verdict.kind, "nogo", "verdict");
  }],
  ["Average humidity of 90% or more caps the score at 3.0", function (site) {
    var d = score(site, madeUp(function (r) { r.rh = 91; r.dew = 7; }));
    check(d.stars <= 3.0, "score should be at most 3.0, got " + d.stars);
  }],
  ["A no-go is never also marked borderline", function (site) {
    var d = score(site, madeUp(function (r, i) { if (i >= 72) r.rain = 1; }));
    equal(d.borderline, false, "borderline");
  }],
  ["Climbing hours follow daylight, within 07:00-22:00", function (site) {
    var hours = function (date) { var c = site.climbingHours(date); return c.from + "-" + c.to; };
    equal(hours("2026-12-26"), "9-17", "late December");
    equal(hours("2026-02-15"), "8-18", "mid-February");
    equal(hours("2026-06-21"), "7-22", "midsummer");
    equal(hours("2026-03-28"), "7-19", "day before the clocks go forward");
    equal(hours("2026-03-29"), "8-20", "day the clocks go forward");
  }],
  ["Sunrise and sunset match Open-Meteo to within 5 minutes", function (site) {
    // [date, sunrise, sunset] at Rocher Canon, from Open-Meteo, in Paris clock time.
    [["2026-01-15", "08:35", "17:21"], ["2026-03-20", "06:52", "19:02"], ["2026-06-21", "05:47", "21:54"],
     ["2026-09-23", "07:37", "19:45"], ["2026-12-26", "08:40", "16:59"]].forEach(function (x) {
      var c = site.climbingHours(x[0]);
      var off = function (hours, clock) { return Math.abs(hours * 60 - (+clock.slice(0, 2) * 60 + +clock.slice(3))); };
      check(off(c.sunrise, x[1]) <= 5, x[0] + " sunrise is " + off(c.sunrise, x[1]).toFixed(1) + " min out");
      check(off(c.sunset, x[2]) <= 5, x[0] + " sunset is " + off(c.sunset, x[2]).toFixed(1) + " min out");
    });
  }],
  ["The best window stays inside the climbing hours", function (site) {
    var d = realDay(site, "2026-12-26");
    equal(d.climb[0].hour, 9, "first hour");
    equal(d.climb[d.climb.length - 1].hour, 16, "last hour");
  }],

  ["Today: hours that have passed are never recommended", function (site) {
    var at = function (hour) {
      var data = madeUp(function (r, i) { if (i >= 82) r.temp = 25; });   // best before 10:00, then hot
      return site.scoreDay(site.buildRows(data), MADE_UP_DAYS[3], site.buildRows(data, true), hour);
    };
    var whole = at(undefined), noon = at(12), late = at(17), evening = at(20);
    equal(whole.bestWindow[0].hour, 7, "window start seen from an earlier day");
    check(noon.bestWindow[0].hour >= 12 && noon.best.hour >= 12, "at 12:00 the window and peak should still be to come");
    equal(noon.over, false, "over at 12:00");
    equal(late.bestWindow.map(function (h) { return h.hour; }).join(), "17,18", "with two hours left, the window");
    equal(evening.over, true, "over at 20:00");
    equal(evening.stars, whole.stars, "score once the day is over");
  }],

  ["Heat: above 30 degrees is a no-go, 25-30 is at most marginal, 24 is not capped", function (site) {
    var at = function (temp) { return score(site, madeUp(function (r) { r.temp = temp; r.rh = 40; })); };
    equal(at(35).verdict.key, "hot", "35 degrees");
    equal(at(30.1).verdict.key, "hot", "30.1 degrees");
    equal(at(30).verdict.key, "warm", "30 degrees");
    equal(at(27).verdict.key, "warm", "27 degrees");
    // Damper air, so that a mild day is only marginal: sun is good advice at 8 degrees, shade at 18.
    var damp = function (temp) { return score(site, madeUp(function (r) { r.temp = temp; r.rh = 91; r.dew = temp - 1.4; r.cloud = 100; })); };
    equal(damp(18).verdict.key, "warm", "18 degrees");
    equal(damp(8).verdict.key, "marginal", "8 degrees");
    check(at(27).stars <= 3.0, "27 degrees should score at most 3.0, got " + at(27).stars);
    check(at(24).stars > 3.0, "24 degrees should score over 3.0, got " + at(24).stars);
    check(at(24).stars >= at(26).stars && at(26).stars > at(30).stars, "hotter should never score better");
  }],
  ["A hot day still offers its cool early hours", function (site) {
    var d = score(site, madeUp(function (r, i) { r.temp = i % 24 < 10 ? 14 : 33; }));
    equal(d.bestWindow[0].hour, 7, "window start");
    equal(d.verdict.kind, "go", "verdict");
  }],

  ["Sky: clear scores best when cool, cloud when warm, and the change is gradual", function (site) {
    var at = function (temp, cloud) { return score(site, madeUp(function (r) { r.temp = temp; r.rh = 40; r.dew = temp - 12; r.cloud = cloud; })).bestWindow[0].score; };
    check(at(10, 10) > at(10, 100), "at 10 degrees clear sky should beat cloud");
    check(at(24, 100) > at(24, 10), "at 24 degrees cloud should beat clear sky");
    check(Math.abs(at(20, 10) - at(20, 100)) < 1e-9, "at 20 degrees cloud should make no difference");
    for (var t = 16; t < 24; t += 0.5) {
      [10, 50, 100].forEach(function (cloud) {
        var step = Math.abs(at(t + 0.5, cloud) - at(t, cloud)) * 5;
        check(step <= 0.15, "half a degree at " + t + " moves the score by " + step.toFixed(2));
      });
    }
  }],

  // ---- agreement with other forecasts ----
  ["Two forecasts against a climbable day make it uncertain; one does not", function (site) {
    equal(site.agreement("go", ["go", "marginal", "nogo", "nogo"]).unsure, true, "GO, two against");
    equal(site.agreement("marginal", ["nogo", "nogo"]).unsure, true, "MARGINAL, two of two against");
    var one = site.agreement("go", ["go", "marginal", "go", "nogo"]);
    equal(one.unsure, false, "GO, one against");
    equal(one.agree + "/" + one.total, "4/5", "count");
    var nogo = site.agreement("nogo", ["go", "go", "go", "go"]);
    equal(nogo.unsure, false, "a no-go stays a no-go");
    equal(nogo.agree + "/" + nogo.total, "1/5", "count for a no-go");
  }],
  ["Other forecasts are scored one by one, and only vote on days they cover fully", function (site) {
    var models = site.OTHERS.models, day = MADE_UP_DAYS[3], all = { time: madeUp().hourly.time };
    var add = function (m, data) { Object.keys(data.hourly).forEach(function (k) { if (k !== "time") all[k + "_" + m] = data.hourly[k]; }); };
    add(models[0], madeUp());
    add(models[1], madeUp(function (r, i) { if (i >= 72) r.rain = 1; }));
    add(models[2], madeUp());
    all["temperature_2m_" + models[2]][80] = null;                              // stops at 08:00
    add(models[3], madeUp());
    all["temperature_2m_" + models[3]][95] = null;                              // only 23:00 missing
    equal(site.otherVerdicts({ hourly: all }, [day]).join(), "go,nogo,go", "votes");
    delete all["precipitation_" + models[0]];
    equal(site.otherVerdicts({ hourly: all }, [day]).join(), "nogo,go", "votes without the first forecast");
  }],

  // ---- text ----
  ["English and French have the same set of texts", function (site) {
    var en = Object.keys(site.STR.en), fr = Object.keys(site.STR.fr);
    var missing = en.filter(function (k) { return fr.indexOf(k) < 0; }).concat(fr.filter(function (k) { return en.indexOf(k) < 0; }));
    equal(missing.join(", "), "", "keys in only one language");
  }]
];

function runTests(site) {
  return TESTS.map(function (t) {
    try { t[1](site); return { name: t[0], ok: true }; }
    catch (e) { return { name: t[0], ok: false, error: e.message }; }
  });
}
