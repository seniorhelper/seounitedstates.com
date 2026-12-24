(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); }, all = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function ev(n, p) { try { gtag("event", n, p); } catch (e) { /* analytics blocked */ } }
  document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest('a[href^="tel:"]'); if (a) { ev("phone_click", { phone_number: a.getAttribute("href").slice(4), link_text: (a.textContent || "").trim().slice(0, 60) }); } }, true);

  /* menu */
  var b = $(".burger"), n = $("#nav");
  if (b && n) {
    var set = function (o) { n.classList.toggle("open", o); b.setAttribute("aria-expanded", String(o)); };
    b.addEventListener("click", function () { set(!n.classList.contains("open")); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && n.classList.contains("open")) { set(false); b.focus(); } });
    document.addEventListener("click", function (e) { if (!e.target.closest(".top")) { set(false); } });
  }
  var hero = $("#hero"), top = $(".top");
  if (hero && top && "IntersectionObserver" in window) { new IntersectionObserver(function (e) { top.classList.toggle("solid", !e[0].isIntersecting); }, { rootMargin: "-80px 0px 0px 0px" }).observe(hero); }

  /* a state picked on the globe carries into the form */
  document.addEventListener("state-picked", function (e) { var w = $("#f-where"); if (w && (!w.value || w.dataset.auto === w.value)) { w.value = e.detail || ""; w.dataset.auto = w.value; } });

  /* lead form */
  all("form[data-lead]").forEach(function (f) {
    var btn = $("button[type=submit]", f), msg = $(".msg", f), label = btn.textContent, busy = false;
    f.addEventListener("submit", function (e) {
      e.preventDefault(); if (busy) { return; } if (!f.reportValidity()) { return; }
      var fd = new FormData(f); busy = true; btn.disabled = true; btn.textContent = "Sending..."; msg.textContent = ""; var old = $(".lead-rescue", f); if (old) { old.remove(); }
      fetch("https://clients.eyetoad.com/lead/send.php", { method: "POST", body: fd, headers: { Accept: "application/json" } }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !(j.ok || j.success === "true")) { throw new Error("send"); } }); }).then(function () {
        ev("generate_lead", { form_id: f.id });
        var d = document.createElement("div"), h = document.createElement("h3"), p = document.createElement("p"); d.className = "done"; d.tabIndex = -1; d.setAttribute("role", "status");
        h.textContent = "Got it. Thank you."; p.textContent = "We typically get back to you within 24 to 48 hours. If it is easier to talk, call 1-800-481-8638."; d.appendChild(h); d.appendChild(p); f.replaceWith(d); d.focus();
      }).catch(function () { busy = false; btn.disabled = false; btn.textContent = label; msg.textContent = "That did not go through. Please try again."; });
    });
  });

  function result(o, title, paras, link) {
    o.textContent = ""; var h = document.createElement("h3"); h.textContent = title; o.appendChild(h);
    paras.forEach(function (t) { var p = document.createElement("p"); p.textContent = t; o.appendChild(p); });
    if (link) { var a = document.createElement("a"); a.className = "btn"; a.href = link[0]; a.textContent = link[1]; o.appendChild(a); }
    o.scrollIntoView({ block: "nearest" });
  }
  function val(f, k) { var x = f.elements[k]; return x ? x.value : ""; }

  /* national or local test */
  var t = $("#fit");
  if (t) {
    t.addEventListener("submit", function (e) {
      e.preventDefault(); var how = val(t, "how"), loc = val(t, "loc"), want = val(t, "want"), can = val(t, "can"), map = val(t, "map"), o = $("#fit-out");
      if (!how || !loc || !want || !can || !map) { result(o, "One more answer needed", ["Pick an option for each of the five questions."]); return; }
      var mapNote = map === "yes" ? "Your main search shows a map, so business profiles and nearby proof matter as much as your website." : map === "no" ? "Your main search shows no map, so page quality and reputation do most of the work." : "Next step: search your main phrase and see if a map shows. A map means Google treats that search as local.";
      if (want !== "metro" && how !== "ship" && can === "no") { result(o, "Not yet. Sort out service first.", ["You want customers in places you cannot serve today. Traffic from there would turn into calls you have to refuse.", "Grow your home market now, and start on a new state when a crew, license or office date is set. " + mapNote], ["/seo-for-new-states/", "See how to line up a new state"]); }
      else if (want === "metro") { result(o, how === "ship" ? "Local first, with room to grow" : "You need local SEO, not national", ["You want customers from one metro. A national campaign would spend your budget on people who will never hire you.", mapNote, "Good news: this is the smaller job."], ["#contact", "Ask what the local job involves"]); }
      else if (how === "ship" && want === "any") { result(o, loc === "none" || loc === "one" ? "You need national SEO" : "National first, plus your locations", ["Customers can buy from any state, so your product, service and guide pages have to compete with the whole country.", loc === "none" || loc === "one" ? "Skip state pages unless something you sell really changes by state, such as shipping rules, price or licensing." : "Your staffed locations still need their own page and profile. Treat that as a second track.", mapNote], ["/national-seo-plan/", "See the first 90 days"]); }
      else if (loc === "few" || loc === "many") { result(o, "You need multi-location SEO", ["You have real places in more than one market. Each one can earn its own page, its own business profile and its own reviews.", loc === "many" ? "With 11 or more locations, the hard part is keeping facts right everywhere. Fix the data before writing new pages." : "With a handful of locations, do each page by hand. It is quicker than fixing copied ones later.", mapNote], ["/multi-location-seo/", "See the location setup"]); }
      else { result(o, "You are expanding. Go one state at a time.", ["You serve from one base and want more ground. Prove one new state, then repeat what worked.", mapNote], ["/seo-for-new-states/", "Plan the next state"]); }
      ev("estimator_use", { form_id: "fit" });
    });
  }

  /* page or no page */
  var g = $("#worth");
  if (g) {
    var run = function () {
      var must = all('[name="must"]:checked', g).length, own = all('[name="own"]:checked', g).length, o = $("#worth-out");
      if (!must) { result(o, "No page yet", ["You have to be able to serve people there. Mention the area on a page you already have, and come back when that changes."]); }
      else if (own >= 3) { result(o, "Yes, build the page", ["You can serve the place and you have " + own + " things to say that no other page on your site says. Write those first and leave the general sales copy out."]); }
      else { result(o, "Not yet. Collect " + (3 - own) + " more", ["You can serve people there, but a page today would repeat your other pages. Add the place to a service area list for now. Get a job photo, a review or a real price from there, then build it."]); }
      o.classList.add("shown");
    };
    g.addEventListener("submit", function (e) { e.preventDefault(); run(); ev("estimator_use", { form_id: "worth" }); });
  }

  /* which state first */
  var k = $("#order");
  if (k) {
    k.addEventListener("submit", function (e) {
      e.preventDefault(); var o = $("#order-out"), rows = [];
      all(".st", k).forEach(function (r) { var s = all("select", r), name = s[0].value; if (!name) { return; } var v = s.slice(1).map(function (x) { return +x.value; }); rows.push({ n: name, v: v, sum: v[0] * 2 + v[1] + v[2] + v[3], stop: v[0] === 0 }); });
      if (rows.length < 2) { result(o, "Pick at least two states", ["The point is to compare them."]); return; }
      rows.sort(function (a, b) { return (a.stop - b.stop) || b.sum - a.sum; });
      var tie = !rows[0].stop && !rows[1].stop && rows[0].sum === rows[1].sum;
      result(o, rows[0].stop ? "None of these is ready" : tie ? rows[0].n + " and " + rows[1].n + " tie" : "Start with " + rows[0].n, [rows[0].stop ? "You cannot serve customers in any of them yet. Fix that before spending on search." : tie ? "Pick the one where you can get a first review sooner." : "It has the best mix of being ready to serve, having people who already know you, and proof you can show."]);
      rows.forEach(function (r) { var d = document.createElement("div"), c = document.createElement("b"), x = document.createElement("div"); d.className = "barw"; c.textContent = r.n + ": " + r.sum + " of 10" + (r.stop ? " (cannot serve yet)" : ""); x.className = "bar"; x.style.setProperty("width", Math.max(3, r.sum * 10) + "%"); d.appendChild(c); d.appendChild(x); o.appendChild(d); });
      ev("estimator_use", { form_id: "order" });
    });
  }
})();
