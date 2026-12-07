"use strict";

(async () => {
  const status = document.getElementById("status");
  const output = document.getElementById("calendar-data");
  const calendar = document.getElementById("calendar");
  const results = document.getElementById("results");
  const search = document.getElementById("search");
  const previous = document.getElementById("previous");
  const next = document.getElementById("next");
  const todayButton = document.getElementById("today");

  function fail(error) {
	console.error("Could not load the calendar:", error);
	status.textContent = "De kalender kon niet worden geladen. Controleer de browserconsole.";
	for (const control of [previous, next, todayButton, search]) control.disabled = true;
  }
  function element(tag, text, className) {
	const node = document.createElement(tag);
	if (text) node.textContent = text;
	if (className) node.className = className;
	return node;
  }

  try {
	const memory = new odin.WasmMemoryInterface();
	let allOfBach = [];
	try {
	  const indexResponse = await fetch("all-of-bach-index.json", { cache: "no-cache" });
	  if (!indexResponse.ok) throw new Error(`All of Bach index: HTTP ${indexResponse.status}`);
	  allOfBach = await indexResponse.json();
	  if (!Array.isArray(allOfBach)) throw new Error("All of Bach index must be an array");
	} catch (error) {
	  allOfBach = [];
	  console.warn("Could not load All of Bach links:", error);
	}

	const response = await fetch("cantate-index.json");
	if (!response.ok) throw new Error(`Cantata data: HTTP ${response.status}`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	await odin.runWasm("app.wasm?v=readings", null, null, memory);
	const ptr = memory.exports.allocate_input(bytes.length);
	if (!ptr) throw new Error("Could not allocate cantata input");
	new Uint8Array(memory.memory.buffer, ptr, bytes.length).set(bytes);
	if (!memory.exports.prepare_cantatas(ptr, bytes.length)) throw new Error("Could not parse cantata data");
	const cache = new Map();
	function getEvents(year) {
	  if (!cache.has(year)) {
		if (!memory.exports.make_calendar(year)) throw new Error(`Could not calculate calendar for ${year}`);
		const entries = JSON.parse(output.textContent);
		cache.set(year, entries.map(entry => ({ ...entry.event, cantatas: entry.cantatas })));
	  }
	  return cache.get(year);
	}
	function localDate() {
	  const date = new Date();
	  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
	}
	function currentChurchYear() {
	  const today = localDate();
	  const year = Number(today.slice(0, 4));
	  return today >= getEvents(year)[0].date ? year : year - 1;
	}
	let year = currentChurchYear();
	const formatter = new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
	function formatDate(date) {
	  const [y, m, d] = date.split("-").map(Number);
	  return formatter.format(new Date(y, m - 1, d));
	}
	function info(cantata) {
	  return [cantata.composer, cantata.composed, cantata.location].filter(Boolean).join(" · ");
	}
	function listeningLink(cantata, service, href, iconClass) {
	  const link = element("a", "", "listening-link");
	  link.href = href;
	  link.target = "_blank";
	  link.rel = "noopener noreferrer";
	  link.setAttribute("aria-label", `Luister naar BWV ${cantata.bwv} op ${service} (opent in een nieuw tabblad)`);
	  link.title = `Luister op ${service}`;
	  const icon = element("span", "", iconClass);
	  icon.setAttribute("aria-hidden", "true");
	  link.append(icon);
	  return link;
	}
	function cantataContent(cantata) {
	  const item = document.createElement("li");
	  const heading = element("div", "", "cantata-heading");
	  const title = element("strong", `BWV ${cantata.bwv} · ${cantata.name}`);
	  const links = element("span", "", "listening-links");
	  links.append(
		listeningLink(cantata, "YouTube", `https://www.youtube.com/results?search_query=${encodeURIComponent(`BWV${cantata.bwv}`)}`, "youtube-icon"),
		listeningLink(cantata, "Spotify", `https://open.spotify.com/search/${encodeURIComponent(`BWV ${cantata.bwv}`)}`, "spotify-icon")
	  );
	  const performance = allOfBach.find(entry => entry.bwv === cantata.bwv && entry.name === cantata.name.trim());
	  if (performance) {
		const link = element("a", "All of Bach", "all-of-bach-link");
		link.href = performance.url;
		link.target = "_blank";
		link.rel = "noopener noreferrer";
		link.title = `Bekijk BWV ${cantata.bwv} bij All of Bach (opent in een nieuw tabblad)`;
		link.setAttribute("aria-label", `All of Bach: BWV ${cantata.bwv}, ${cantata.name} (opent in een nieuw tabblad)`);
		links.append(link);
	  }
	  heading.append(title, links);
	  item.append(heading, element("span", info(cantata), "meta"));
	  const readings = [
		cantata.epistle?.trim() && `Lezing: ${cantata.epistle.trim()}`,
		cantata.gospel?.trim() && `Evangelie: ${cantata.gospel.trim()}`
	  ].filter(Boolean);
	  if (readings.length) {
		const line = element("span", readings.join(" · "), "meta cantata-readings");
		line.tabIndex = 0;
		item.append(line);
	  }
	  if (cantata.notes) item.append(element("p", cantata.notes, "meta"));
	//   if (cantata.schweitzer) item.append(element("p", `Schweitzer: ${cantata.schweitzer}`, "meta"));
	  return item;
	}
	function showCalendar(targetId, shouldScroll = false) {
	  const events = getEvents(year);
	  const nowYear = currentChurchYear();
	  const today = localDate();
	  const upcoming = year === nowYear ? events.find(event => event.date >= today) : null;
	  document.getElementById("year-label").textContent = `Kalender ${year}-${year + 1}`;
	  previous.disabled = year <= 1583;
	  next.disabled = year >= 9998;
	  calendar.replaceChildren();
	  let scrollTarget = null;
	  for (const event of events) {
		const details = element("details", "", "event-card");
		details.id = `event-${event.id}`;
		if (upcoming && event.id === upcoming.id) details.classList.add("upcoming");
		if (event.id === targetId || (!targetId && upcoming && event.id === upcoming.id)) {
		  details.open = true;
		  scrollTarget = details;
		}
		const summary = document.createElement("summary");
		if (upcoming && event.id === upcoming.id) summary.append(element("span", "Eerstvolgende", "badge"));
		const heading = element("span", "", "event-heading");
		const title = element("span", "", "event-title");
		const icon = element("span", "", "expander-icon");
		icon.setAttribute("aria-hidden", "true");
		title.append(icon, element("span", event.name));
		const time = element("time", formatDate(event.date));
		time.dateTime = event.date;
		heading.append(title, time);
		summary.append(heading);
		if (event.short_description) summary.append(element("span", event.short_description, "event-subtitle"));
		const body = element("div", "", "event-body");
		if (event.description) body.append(element("p", event.description));
		const list = document.createElement("ul");
		for (const item of event.cantatas || []) list.append(cantataContent(item));
		body.append(list);
		details.append(summary, body);
		calendar.append(details);
	  }
	  status.textContent = "";
	  if (scrollTarget && shouldScroll) scrollTarget.scrollIntoView({ block: "start" });
	}
	function jumpToEvent(id) {
	  try {
		const currentYear = currentChurchYear();
		if (!getEvents(currentYear).some(event => event.id === id)) {
		  status.textContent = `Deze gebeurtenis valt niet in het huidige kerkelijk jaar (${currentYear}-${currentYear + 1}).`;
		  return;
		}
		year = currentYear;
		search.value = "";
		results.hidden = true;
		calendar.hidden = false;
		showCalendar(id, true);
	  } catch (error) { fail(error); }
	}
	function showResults() {
	  const query = search.value.trim();
	  results.hidden = !query;
	  calendar.hidden = !!query;
	  if (!query) { results.replaceChildren(); status.textContent = ""; return; }
	  const currentYear = currentChurchYear();
	  const bytes = new TextEncoder().encode(query);
	  const ptr = memory.exports.allocate_input(bytes.length);
	  if (!ptr) throw new Error("Could not allocate search input");
	  new Uint8Array(memory.memory.buffer, ptr, bytes.length).set(bytes);
	  if (!memory.exports.search_catalogue(ptr, bytes.length, currentYear)) throw new Error("Could not search cantata data");
	  const matches = JSON.parse(output.textContent) || [];
	  const title = element("h2", `${matches.length} ${matches.length === 1 ? "resultaat" : "resultaten"}`);
	  const list = element("ul", "", "result-list");
	  for (const match of matches) {
		const cantata = match.cantata;
		const item = cantataContent(cantata);
		const eventName = match.event_name;
		if (eventName && match.in_current_year) {
		  const button = element("button", `Bekijk ${eventName} in de kalender`);
		  button.type = "button";
		  button.addEventListener("click", () => jumpToEvent(cantata.event));
		  item.append(element("br"), button);
		} else if (eventName) {
		  item.append(element("span", `${eventName} valt niet in het huidige kerkelijk jaar (${currentYear}-${currentYear + 1}).`, "meta"));
		} else if (cantata.event) {
		  item.append(element("span", `Gebeurtenis: ${cantata.event}`, "meta"));
		} else {
		  item.append(element("span", "Geen kerkelijke gebeurtenis gekoppeld", "meta"));
		}
		list.append(item);
	  }
	  results.replaceChildren(title, list);
	  status.textContent = "";
	}
	function safely(action) { try { action(); } catch (error) { fail(error); } }
	previous.addEventListener("click", () => safely(() => { year--; showCalendar(); if (search.value.trim()) showResults(); }));
	next.addEventListener("click", () => safely(() => { year++; showCalendar(); if (search.value.trim()) showResults(); }));
	todayButton.addEventListener("click", () => safely(() => { year = currentChurchYear(); search.value = ""; results.hidden = true; calendar.hidden = false; showCalendar(null, true); }));
	search.addEventListener("input", () => safely(showResults));
	search.disabled = false;
	todayButton.disabled = false;
	showCalendar(null, true);
  } catch (error) { fail(error); }
})();
