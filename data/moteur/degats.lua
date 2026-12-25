-- Dégâts du build importé, calculés par le vrai moteur de Path of Building (dossier voisin, licence MIT), sans fenêtre ni Internet.
-- Lancé par src/main/damage.ts. Une demande JSON par ligne en entrée ; les réponses commencent par « @@ », tout le reste est ignoré.
--   {"cmd":"load","id":1,"xml":"…","spec":1,"skills":1,"items":1}  → les compétences et leurs dégâts
--   {"cmd":"solve","id":2,"group":9,"goal":"damage"}               → les meilleures améliorations, une par une, par morceaux ; goal "survive" : pour encaisser des coups plus gros
--   {"cmd":"plan","id":3,"group":9}                                → une suite de changements, chacun mesuré avec les précédents en place, pour les dégâts et la survie
arg = {}
package.path = "../lua/?.lua;../lua/?/init.lua;" .. package.path
local write, flush, lines = io.write, io.flush, io.lines()
print = function() end
-- lua-utf8 (module compilé) ne sert ici qu'à écrire des nombres : les fonctions de texte ordinaires suffisent
package.preload["lua-utf8"] = function()
	local m = {}
	for k, v in pairs(string) do m[k] = v end
	function m.next(_, i, n) return (i or 1) + (n or 1) end
	return m
end
local json = require("dkjson")
local function send(id, t) t.id = id write("@@", json.encode(t), "\n") flush() end

-- aucun fichier n'est écrit : le moteur ne doit rien enregistrer sur le PC du joueur
local open = io.open
io.open = function(path, mode) if mode and mode:find("[wa+]") then return nil, "lecture seule" end return open(path, mode) end
os.execute, os.remove, os.rename, io.popen = nil, function() end, function() end, nil

dofile("HeadlessWrapper.lua")
ConPrintf = function() end
local KEYS = { "Life", "EnergyShield", "Armour", "Evasion", "Spirit", "SpiritUnreserved", "EffectiveBlockChance", "FireResist", "ColdResist", "LightningResist", "ChaosResist", "FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap", "ChaosResistOverCap",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken", "ManaCost", "LifeCost", "ReqStr", "ReqDex", "ReqInt", "Str", "Dex", "Int", "Mana", "LifeRegenRecovery" }
local HIT = { "TotalDPS", "AverageDamage", "Speed", "CritChance", "CritMultiplier", "HitChance", "IgniteDPS", "BleedDPS", "PoisonDPS", "CullingDPS", "TotalDotDPS" }

local function num(v) return type(v) == "number" and v == v and v < math.huge and v > -math.huge and v or 0 end
local function dps(o) return num(o.CombinedDPS) + num(o.Minion and o.Minion.CombinedDPS) end
local function pick(o, keys) local t = {} for _, k in ipairs(keys) do t[k] = num(o[k]) end return t end

-- Encaisser : la moyenne (géométrique) du plus gros coup de chaque type qui ne tue pas, Vie, Mana et barrières pleins
local TYPES = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }
local function survive(o) local n = 1 for _, t in ipairs(TYPES) do n = n * num(o[t .. "MaximumHitTaken"]) end return n ^ 0.2 end
local GOAL = { damage = dps, survive = survive, plan = function(o) return (dps(o) * survive(o)) ^ 0.5 end }
local function stats(o) local t = pick(o, KEYS) t.dps, t.survive = dps(o), survive(o) return t end

-- Soutiens qui changent la façon de jouer ou demandent une condition, d'après leur texte : Path of Building la suppose toujours remplie
local COND = { "requirement", "only be used", "cannot be used", "only takes effect", "consume", "over time", "Ancestral Boost", "maximum Rage", "how close", "depending on", "Empowered", "Runic Ward cost", "Infusion", "Remnant",
	-- ou qui enlèvent un effet dont le build peut vivre (geler, embraser…), ou prennent de la Vie
	"unable to", "cannot themselves", "themselves", "cannot inflict", "preventing them from", "preventing it from", "Sacrifice" }
local function conditional(e) for _, w in ipairs(COND) do if (e.description or ""):find(w, 1, true) then return true end end end

local function gemOf(group)
	for _, g in ipairs(group.gemList) do local e = g.gemData and g.gemData.grantedEffect or g.grantedEffect if e and not e.support then return g, e end end
end
local function use(index)
	build.mainSocketGroup = index
	build.modFlag, build.buildFlag = true, true
	runCallback("OnFrame")
end

local last
local function open_build(q)
	if type(q.xml) ~= "string" or not q.xml:find("<PathOfBuilding2", 1, true) then error("ce n'est pas un build de Path of Building PoE2", 0) end
	-- Path of Building ouvrirait une fenêtre d'erreur et garderait un build à moitié lu (mauvaise classe, arbre vide) : aucun chiffre alors
	local refused
	__mainObject__.ShowErrMsg = function(_, text, ...) refused = refused or tostring(text):format(...):gsub("%^%d", "") end
	loadBuildFromXML(q.xml, "overlay")
	if refused then error("Path of Building ne lit pas ce build en entier (" .. refused .. ")", 0) end
	if not build.spec or not build.calcsTab.mainOutput then error("build illisible") end
	if q.spec and build.treeTab.specList[q.spec] then build.treeTab:SetActiveSpec(q.spec) end
	if q.skills and build.skillsTab.skillSets[q.skills] then build.skillsTab:SetActiveSkillSet(q.skills) end
	if q.items and build.itemsTab.itemSets[q.items] then build.itemsTab:SetActiveItemSet(q.items) end
	if q.config and build.configTab.configSets and build.configTab.configSets[q.config] then build.configTab:SetActiveConfigSet(q.config) end
	last = q
end

local function load(q)
	open_build(q)
	local main, out = build.mainSocketGroup, {}
	for i, g in ipairs(build.skillsTab.socketGroupList) do
		local gem, effect = gemOf(g)
		if g.enabled and (i == main or (g.source ~= "Default Attack" and g.source ~= "Explode")) then
			use(i)
			local o = build.calcsTab.mainOutput
			if dps(o) > 0 then
				local shown = build.calcsTab.mainEnv.player.mainSkill
				out[#out + 1] = { group = i, name = shown and shown.activeEffect.grantedEffect.name or effect and effect.name or g.displayLabel, gem = gem and (gem.gemData and gem.gemData.name or gem.nameSpec) or nil, dps = dps(o), hit = pick(o, HIT), minion = num(o.Minion and o.Minion.CombinedDPS) > 0 or nil }
			end
		end
	end
	-- une autre étape a d'autres gemmes : si le groupe principal n'y fait pas de dégâts, la compétence la plus forte le remplace
	local best, kept
	for _, g in ipairs(out) do kept = kept or g.group == main if not best or g.dps > best.dps then best = g end end
	if not kept and best then main = best.group end
	use(main)
	local boss = build.configTab.varControls.enemyIsBoss
	boss = boss and boss.list and boss.list[boss.selIndex or 1]
	return { groups = out, main = main, level = build.characterLevel, boss = boss and boss.val or nil }
end

--- Un passif qui donne une compétence (la barrière d'Égide magique…) : l'essai à blanc du moteur l'oublie. Il faut le prendre, mesurer, puis le rendre.
local function grants(add) for n in pairs(add) do for _, l in ipairs(n.sd or {}) do if l:find("Grants Skill", 1, true) then return true end end end end
local function taken(add, group)
	local spec, ids, had = build.spec, {}, {}
	for i in pairs(spec.allocNodes) do had[i] = true end
	for n in pairs(add) do ids[#ids + 1] = n.id end
	table.sort(ids)
	for _, i in ipairs(ids) do if not spec.nodes[i].alloc then spec:AllocNode(spec.nodes[i]) end end
	use(group)
	local o = build.calcsTab.mainOutput
	-- prendre un passif prend aussi le chemin qui y mène : tout ce qui n'était pas là avant est rendu
	local extra = {}
	for i in pairs(spec.allocNodes) do if not had[i] then extra[#extra + 1] = i end end
	for _, i in ipairs(extra) do if spec.nodes[i].alloc then spec:DeallocNode(spec.nodes[i]) end end
	use(group)
	return o
end

-- Un changement acceptable : au plus 2 % de dégâts ou de survie perdus, 10 % sur un seul type de coup, et ni Esprit ni attribut qui manque
local function legal(was, o)
	if dps(o) < dps(was) * 0.98 or survive(o) < survive(was) * 0.98 then return false end
	for _, t in ipairs(TYPES) do if num(o[t .. "MaximumHitTaken"]) < num(was[t .. "MaximumHitTaken"]) * 0.9 then return false end end
	if num(o.SpiritUnreserved) < 0 and num(o.SpiritUnreserved) < num(was.SpiritUnreserved) then return false end
	for _, a in ipairs({ "Str", "Dex", "Int" }) do
		local lack = num(o["Req" .. a]) - num(o[a])
		if lack > 0 and lack > num(was["Req" .. a]) - num(was[a]) then return false end
	end
	return true
end

--- Paires de passifs d'ascendance que les points restants permettent ; ascendGain (solve) : ce que chacun donne seul.
function ascendancy_pairs(spec, asc)
	local list, out = {}, {}
	for _, n in pairs(spec.nodes) do
		if n.ascendancyName and not n.alloc and n.path and n.type == "Notable" and not n.isMultipleChoice and not n.isMultipleChoiceOption and asc + (n.pathDist or 1000) <= 8 then list[#list + 1] = n end
	end
	table.sort(list, function(a, b) if a.pathDist ~= b.pathDist then return a.pathDist < b.pathDist end return a.id < b.id end) -- dans l'ordre où on les prend
	for i, a in ipairs(list) do for j = i + 1, #list do
		local b, add, ids = list[j], {}, {}
		for _, n in ipairs({ a, b }) do for _, p in ipairs(n.path) do if not add[p] then add[p] = true ids[#ids + 1] = tostring(p.id) end end end
		if asc + #ids <= 8 then out[#out + 1] = { a = a, b = b, add = add, ids = ids } end
	end end
	return out
end

--- Texte d'une ligne sans ses valeurs : « +(5-8) to Strength » et « +7 to Strength » donnent la même clé.
local function shape(line) return (line:gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "#"):gsub("[%d%.]+", "#"):gsub("[+-]#", "#")) end

--- Une ligne de plus, à la place de la moins utile du même côté (préfixe ou suffixe), sur chaque rare porté.
-- Valeur choisie : l'avant-dernier palier que le personnage peut porter, au milieu ; PoB ne dit pas la rareté du mod.
local function rares(q, base, score, fast, full, found)
	local items = build.itemsTab
	for name, slot in pairs(items.slots) do
		local item = slot.selItemId and items.items[slot.selItemId]
		if item and item.rarity == "RARE" and item.affixes and slot.nodeId == nil and not name:find("Swap") then
			-- le même objet en simple texte, dont on peut changer une ligne
			local raw = {}
			for l in item:BuildRaw():gmatch("[^\n]+") do if not l:find("^Crafted: ") and not l:find("^Prefix: ") and not l:find("^Suffix: ") then raw[#raw + 1] = l end end
			local function remade(without, with)
				local out, left = {}, {}
				for _, l in ipairs(without or {}) do left[l] = (left[l] or 0) + 1 end
				for _, l in ipairs(raw) do local text = l:gsub("{.-}", "") if (left[text] or 0) > 0 then left[text] = left[text] - 1 else out[#out + 1] = l end end
				for _, l in ipairs(with or {}) do out[#out + 1] = l end
				local n = new("Item"):Item(table.concat(out, "\n"))
				n.runes = copyTable(item.runes, true)
				return { repSlotName = name, repItem = n }
			end
			-- ce qui peut sortir sur cette base, par sorte de ligne, du plus bas palier au plus haut
			local sorts, known = {}, {}
			for id, mod in pairs(item.affixes) do
				if (mod.type == "Prefix" or mod.type == "Suffix") and mod[1] and item:GetModSpawnWeight(mod) > 0 then
					local text = {}
					for i, l in ipairs(mod) do text[i] = shape(l) end
					local key = mod.type .. mod.group .. table.concat(text, "|")
					sorts[key] = sorts[key] or { key = key, type = mod.type, group = mod.group, tiers = {} }
					table.insert(sorts[key].tiers, mod)
					if not mod[2] then local k = known[text[1]] if k == nil then known[text[1]] = { type = mod.type, group = mod.group } elseif k and k.type ~= mod.type then known[text[1]] = false end end
				end
			end
			-- les mods de l'objet : écrits dans le code, sinon retrouvés par leur texte quand il n'y a pas de doute
			local units, free, lines = {}, {}, {}
			for _, m in ipairs(item.explicitModLines) do lines[m.line] = (lines[m.line] or 0) + 1 end
			if item.crafted then
				for type, list in pairs({ Prefix = item.prefixes, Suffix = item.suffixes }) do
					local count, custom = 0, 0
					for _, m in ipairs(item.explicitModLines) do if m.custom then custom = custom + 1 end end
					for i = 1, list.limit or item.affixLimit / 2 do
						local mod = list[i] and item.affixes[list[i].modId]
						if mod then
							local u, whole = { type = type, group = mod.group, lines = {}, stuck = list[i].fractured }, true
							for k, l in ipairs(mod) do u.lines[k] = l if not lines[l] then whole = false end end
							u.stuck = u.stuck or not whole
							units[#units + 1] = u
						else count = count + 1 end
					end
					free[type] = count > 0 and custom == 0
				end
			else
				-- une ligne qui peut être la moitié d'un mod double présent en entier : on ne sait pas laquelle, elle reste
				local shapes = {}
				for l in pairs(lines) do shapes[shape(l)] = true end
				for _, s in pairs(sorts) do
					local whole = s.tiers[1][2] ~= nil
					for _, l in ipairs(s.tiers[1]) do whole = whole and shapes[shape(l)] end
					if whole then for _, l in ipairs(s.tiers[1]) do known[shape(l)] = false end end
				end
				for _, m in ipairs(item.explicitModLines) do local k = known[shape(m.line)] if k then units[#units + 1] = { type = k.type, group = k.group, lines = { m.line }, stuck = m.fractured } end end
			end
			-- l'objet recopié doit redonner les mêmes chiffres, sinon rien n'est proposé pour lui
			if #units > 0 and math.abs(GOAL.plan(full(remade())) - GOAL.plan(base)) <= GOAL.plan(base) * 1e-6 then
				local weak = {}
				for _, u in ipairs(units) do
					if not u.stuck then
						local o = full(remade(u.lines))
						local v = GOAL.plan(o)
						if legal(base, o) and (not weak[u.type] or v > weak[u.type].v) then weak[u.type] = { u = u, v = v } end
					end
				end
				for key, s in pairs(sorts) do
					table.sort(s.tiers, function(a, b) return a.level < b.level end)
					local able = {}
					for _, m in ipairs(s.tiers) do if math.floor(m.level * 0.8) <= build.characterLevel then able[#able + 1] = m end end
					local mod, same = able[math.max(1, #able - 1)], nil
					for _, u in ipairs(units) do if u.group == s.group then same = u end end
					local out = same or not free[s.type] and weak[s.type] and weak[s.type].u
					if mod and (out and not out.stuck or not same and free[s.type]) then
						local with = {}
						for i, l in ipairs(mod) do with[i] = itemLib.applyRange(l, 0.5) end
						local over = remade(out and out.lines, with)
						local gain = fast(over) - score(base)
						if gain > score(base) * 0.005 then
							local old = {}
							for i, l in ipairs(out and out.lines or {}) do old[i] = l for _, m in ipairs(item.explicitModLines) do if m.line == l then old[i] = itemLib.applyRange(l, m.range or 0.5) end end end
							found[#found + 1] = { key = name .. key, rate = gain, over = over, sort = name:gsub("%d", "") .. key, send = { en = item.title or item.baseName, slot = name, new = with, gone = out and old or nil } }
						end
					end
				end
			else io.stderr:write("copie infidele ", name, "\n") end
		end
	end
	-- deux idées au plus par objet, et pas deux fois la même pour les deux bagues
	table.sort(found, function(a, b) if a.rate ~= b.rate then return a.rate > b.rate end return a.key < b.key end)
	local kept, count, had = {}, {}, {}
	for _, f in ipairs(found) do local n = f.send.slot if not had[f.sort] then had[f.sort] = true count[n] = (count[n] or 0) + 1 if count[n] <= 2 then kept[#kept + 1] = f end end end
	return kept
end

--- Les solutions testées une par une : {gain, …}. « full » refait le calcul complet pour montrer ce qui change à côté.
--- pool : au lieu de répondre, y ranger tout ce qui a été trouvé (pour le plan).
local function solve(id, q, pool)
	use(q.group)
	local goal = q.goal or "damage"
	local score = GOAL[goal]
	local calc, base = build.calcsTab:GetMiscCalculator()
	local before, spec, items = score(base), build.spec, build.itemsTab
	-- les coups encaissés demandent le calcul complet ; les dégâts seuls s'en passent
	local full = function(over) if over and over.addNodes and grants(over.addNodes) then local o = taken(over.addNodes, q.group) calc = build.calcsTab:GetMiscCalculator() return o end return calc(over, false) end
	local fast = function(over) if over and over.addNodes and grants(over.addNodes) then return score(full(over)) end return score(calc(over, false, nil, goal == "damage")) end
	local function report(part, found, keep)
		if pool then for _, f in ipairs(found) do f.part = part pool[#pool + 1] = f end send(id, { step = part }) return end
		table.sort(found, function(a, b) if a.rate ~= b.rate then return a.rate > b.rate end return a.key < b.key end)
		local out, seen = {}, {}
		for _, f in ipairs(found) do
			if #out == keep then break end
			if not seen[f.same or f.key] then
				seen[f.same or f.key] = true
				if f.on then f.on() end
				local o = full(f.over)
				if f.off then f.off() end
				f.send.after, f.send.now = score(o), stats(o)
				out[#out + 1] = f.send
			end
		end
		send(id, { part = part, goal = goal, before = before, was = stats(base), list = out })
	end

	-- 1. passifs : l'effet de chacun seul, puis le chemin entier des plus prometteurs
	local alone, nodes, asc = {}, {}, 0
	for _, n in pairs(spec.allocNodes) do if n.ascendancyName and n.type ~= "AscendClassStart" then asc = asc + 1 end end
	for _, n in pairs(spec.nodes) do
		local d = n.pathDist or 1000
		if not n.alloc and n.path and n.modKey ~= "" and d <= 5 and (n.type == "Normal" or n.type == "Notable" or n.type == "Keystone") and not n.isAttribute and not (n.ascendancyName and asc + d > 8) then
			if not alone[n.modKey] then alone[n.modKey] = fast({ addNodes = { [n] = true } }) - before end
			if alone[n.modKey] > before * 0.002 then nodes[#nodes + 1] = { n = n, d = d, v = alone[n.modKey] / d } end
		end
	end
	table.sort(nodes, function(a, b) if a.v ~= b.v then return a.v > b.v end return a.n.id < b.n.id end)
	local found = {}
	for i = 1, math.min(60, #nodes) do
		local n, add, ids = nodes[i].n, {}, {}
		for _, p in ipairs(n.path) do add[p] = true ids[#ids + 1] = tostring(p.id) end
		local gain = fast({ addNodes = add }) - before
		if gain > before * 0.002 then found[#found + 1] = { key = n.id, same = n.dn, rate = gain / #ids, over = { addNodes = add }, node = n, send = { id = tostring(n.id), en = n.dn, path = ids, ascendancy = n.ascendancyName and true or nil } } end
	end
	for _, n in pairs(spec.nodes) do n.ascendGain = nil end
	for _, f in ipairs(found) do f.node.ascendGain = f.rate * #f.send.path end
	-- deux passifs d'ascendance qui ne valent que l'un avec l'autre (une barrière, et ce qui l'étend)
	if not pool then for _, p in ipairs(ascendancy_pairs(spec, asc)) do
		local gain = fast({ addNodes = p.add }) - before
		if gain > before * 0.002 and gain > 1.1 * (math.max(0, p.a.ascendGain or 0) + math.max(0, p.b.ascendGain or 0)) then found[#found + 1] = { key = p.a.id + p.b.id / 1e6, rate = gain / #p.ids, over = { addNodes = p.add }, send = { id = tostring(p.a.id), en = p.a.dn, also = tostring(p.b.id), alsoEn = p.b.dn, path = p.ids, ascendancy = true } } end
	end end
	report("passive", found, 6)

	-- 2. niveau des gemmes : jusqu'au plus haut que permet le niveau du personnage, dans ce groupe et dans les autres (hérauts, étendards…)
	found = {}
	for k, group in ipairs(build.skillsTab.socketGroupList) do
		-- source : compétence donnée par un objet ou un passif, elle ne se monte pas
		for i, g in ipairs(group.enabled and not group.source and group.gemList or {}) do
			local e, d, from = g.gemData and g.gemData.grantedEffect, g.gemData, g.level
			if e and not e.support and g.enabled then
				local to = from
				for n = from + 1, math.min(d.naturalMaxLevel or 1, #e.levels) do if (e.levels[n].levelRequirement or 1) <= build.characterLevel then to = n end end
				if to > from then
					-- les attributs demandés suivent le niveau
					local function set(n) g.level = n build.skillsTab:ProcessSocketGroup(group) end
					set(to)
					local gain = fast() - before
					set(from)
					if gain > before * 0.002 then found[#found + 1] = { key = k * 100 + i, rate = gain, on = function() set(to) end, off = function() set(from) end, gem = g, send = { en = d.name, from = from, to = to } } end
				end
			end
		end
	end
	report("gem", found, 4)

	-- 3. soutiens (sans effet sur les coups que l'on encaisse)
	if goal ~= "survive" then
	-- soutiens : l'apport de chacun posé en plus, puis l'échange exact des meilleurs avec chaque soutien en place
	local group = build.skillsTab.socketGroupList[q.group]
	local gems, active = group.gemList, build.calcsTab.mainEnv.player.mainSkill
	found = {}
	if active then
		local have, place = {}, {}
		for i, g in ipairs(gems) do if g.gemData and g.gemData.grantedEffect.support then place[#place + 1] = i have[g.gemData.gemFamily or g.gemData.name] = i have[g.gemData.name] = i end end
		local function gem(d) return { level = build.skillsTab:ProcessGemLevel(d), quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true, gemId = d.id, nameSpec = d.name, skillId = d.grantedEffectId, gemData = d } end
		local best = {}
		for _, d in pairs(build.data.gems) do
			local e = d.grantedEffect
			if e and e.support and not e.legacy and not e.fromItem and not e.fromTree and not have[d.name] and calcLib.canGrantedEffectSupportActiveSkill(e, active) and ((e.levels[1] or {}).levelRequirement or 1) <= build.characterLevel then
				gems[#gems + 1] = gem(d)
				local gain = fast() - before
				gems[#gems] = nil
				if gain > before * 0.01 then best[#best + 1] = { d = d, v = gain, cond = conditional(e) } end
			end
		end
		table.sort(best, function(a, b) if a.v ~= b.v then return a.v > b.v end return a.d.name < b.d.name end)
		local kept = { [true] = 0, [false] = 0 }
		for _, b in ipairs(best) do
			local d, c = b.d, b.cond or false
			kept[c] = kept[c] + 1
			if kept[c] > (c and 4 or 10) then goto next end
			local spots = have[d.gemFamily or d.name] and { have[d.gemFamily or d.name] } or #place < 5 and { #gems + 1 } or place
			for _, at in ipairs(spots) do
				local old, new = gems[at], gem(d)
				gems[at] = new
				local gain = fast() - before
				gems[at] = old
				if gain > before * 0.002 then found[#found + 1] = { key = d.name .. at, same = d.gemFamily or d.name, rate = gain, on = function() gems[at] = new end, off = function() gems[at] = old end, d = d, at = at, gem = gem, send = { en = d.name, old = old and old.gemData.name or nil, lineage = d.grantedEffect.isLineage and true or nil, cond = b.cond } } end
			end
			::next::
		end
	end
	report("support", found, 9)
	end

	-- 4. uniques (pas dans le plan : leur prix et leurs autres lignes décident)
	if not pool then
	-- à valeurs moyennes, à la place de l'objet porté
	found = {}
	-- ceux dont les lignes sont tirées dans une longue liste (Loreweave, Megalomaniac…) : aucun tirage n'est « le bon », pas proposés
	local drawn = {}
	for _, raw in ipairs(data.uniques.generated) do drawn[raw:match("^%s*([^\r\n]+)")] = true end
	for _, u in pairs(main.uniqueDB.list) do
		if not drawn[u.title] and not u.hasAltVariant and (u.requirements and u.requirements.level or 0) <= build.characterLevel and u.type ~= "Jewel" and not (u.type or ""):find("Flask") and u.type ~= "Charm" then
			for name, slot in pairs(items.slots) do
				local worn = slot.selItemId and items.items[slot.selItemId]
				if worn and slot.nodeId == nil and not name:find("Swap") and not name:find("Flask") and not name:find("Charm") and worn.title ~= u.title and items:IsItemValidForSlot(u, name) and not (name == "Weapon 2" and worn.type ~= u.type) then
					local over = { repSlotName = name, repItem = u }
					local gain = fast(over) - before
					if gain > before * 0.002 then found[#found + 1] = { key = name .. u.title, same = u.title, rate = gain, over = over, send = { en = u.title, slot = name, item = worn.title or worn.baseName } } end
				end
			end
		end
	end
	report("unique", found, 5)
	report("rare", rares(q, base, score, fast, full, {}), 8)
	end

	-- 5. runes : chacune à la place de chaque rune posée, ou dans une châsse vide
	found = {}
	for name, slot in pairs(items.slots) do
		local item = slot.selItemId and items.items[slot.selItemId]
		if item and (item.itemSocketCount or 0) > 0 and not name:find("Swap") and slot.nodeId == nil then
			local closed = item.corrupted or item.sanctified
			-- l'objet recopié tel quel doit redonner les mêmes dégâts, sinon rien n'est proposé pour lui
			local same = math.abs(fast({ repSlotName = name, repItem = new_item(item) }) - before) <= before * 1e-6
			if not same then io.stderr:write("copie infidele ", name, "\n") end
			for _, rune in ipairs(same and items:GetValidRunesForItem(item) or {}) do
				local data = data.itemMods.Runes[rune.name]
				local able = data and rune.req <= build.characterLevel and not rune.isSocketBound
				if able and closed then able = false for _, m in pairs(data) do if m.canSocketInCorruptedSanctified then able = true end end end
				if able and rune.limit then for _, other in pairs(items.slots) do local it = other.selItemId and items.items[other.selItemId] for _, r in ipairs(it and it.runes or {}) do if r == rune.name then able = false end end end end
				local tried = {}
				for i = 1, able and item.itemSocketCount or 0 do
					local old = item.runes[i] or "None"
					if old ~= rune.name and not tried[old] then
						tried[old] = true
						local new = new_item(item)
						new.runes[i] = rune.name
						new:UpdateRunes()
						new:BuildAndParseRaw()
						if new.runes[i] ~= rune.name then goto continue end
						local over = { repSlotName = name, repItem = new }
						local gain = fast(over) - before
						if gain > before * 0.002 then found[#found + 1] = { key = name .. rune.name .. old, same = name .. (rune.label or rune.name):gsub("[%d%.%-%(%)]+", "#"), rate = gain, over = over, slot = slot, i = i, rune = rune, send = { en = rune.name, old = old, slot = name, item = item.title or item.baseName, corrupted = closed and true or nil } } end
						::continue::
					end
				end
			end
		end
	end
	report("rune", found, 4)
end

function new_item(item)
	local n = new("Item"):Item(item:BuildRaw())
	n.runes = copyTable(item.runes, true)
	return n
end

--- Le plan : à chaque pas, le changement qui rapporte le plus par point (une gemme montée, une rune ou un soutien compte pour un), posé pour de bon, puis tout est remesuré.
-- Un pas ne fait jamais perdre plus de 2 % de dégâts ou de survie, ni manquer d'Esprit ou d'attributs.
local STEPS, POINTS = 10, 8
local function plan(id, q)
	local pool, spec, items = {}, build.spec, build.itemsTab
	q.goal = "plan"
	solve(id, q, pool)
	local gems, spent, fixed, used = build.skillsTab.socketGroupList[q.group].gemList, 0, {}, {}
	for step = 0, STEPS do
		use(q.group)
		local calc, base = build.calcsTab:GetMiscCalculator()
		local asc, best = 0, nil
		for _, n in pairs(spec.allocNodes) do if n.ascendancyName and n.type ~= "AscendClassStart" then asc = asc + 1 end end
		if step == 0 then send(id, { plan = 0, now = stats(base) }) else
			local sent = fixed.sent
			sent.now, sent.plan = stats(base), step
			send(id, sent)
		end
		if step == STEPS then break end
		local function try(over, cost, sent, apply)
			local o
			if over and over.addNodes and grants(over.addNodes) then o = taken(over.addNodes, q.group) calc = build.calcsTab:GetMiscCalculator() else o = calc(over, false) end
			local rate = math.log(math.max(GOAL.plan(o), 1e-9) / GOAL.plan(base)) / cost
			if rate > 0.004 and (not best or rate > best.rate) and legal(base, o) then best = { rate = rate, sent = sent, apply = apply } end
		end
		local function nodes(add, ids, list, sent)
			sent.kind, sent.path = "passive", ids
			try({ addNodes = add }, #ids, sent, function()
				for _, n in ipairs(list) do spec:AllocNode(spec.nodes[n.id]) end
				if not sent.ascendancy then spent = spent + #ids end
			end)
		end
		for _, f in ipairs(pool) do
			if f.part == "passive" and f.node.type ~= "Keystone" and not f.node.alloc and f.node.path then -- une clé de voûte change la façon de jouer
				local n, add, ids = f.node, {}, {}
				for _, p in ipairs(n.path) do add[p] = true ids[#ids + 1] = tostring(p.id) end
				if n.ascendancyName and asc + #ids <= 8 or not n.ascendancyName and spent + #ids <= POINTS then nodes(add, ids, { n }, { id = tostring(n.id), en = n.dn, ascendancy = n.ascendancyName and true or nil }) end
			elseif f.part == "gem" and not fixed[f.gem] then
				f.on()
				try(nil, 1, { kind = "gem", en = f.send.en, from = f.send.from, to = f.send.to }, function() f.on() fixed[f.gem] = true end)
				f.off()
			elseif f.part == "support" and not f.send.cond and not f.send.lineage then
				local count, twice = 0, false
				for i, g in ipairs(gems) do if g.gemData and g.gemData.grantedEffect.support then count = count + 1 if i ~= f.at and (g.gemData.gemFamily or g.gemData.name) == (f.d.gemFamily or f.d.name) or g.gemData == f.d then twice = true end end end
				local at = f.send.old and f.at or #gems + 1
				if not twice and not fixed["gem" .. at] and (f.send.old or count < 5) then
					local old, new = gems[at], f.gem(f.d)
					gems[at] = new
					try(nil, 1, { kind = "support", en = f.d.name, old = old and old.gemData.name or nil }, function() gems[at] = new fixed["gem" .. at] = true end)
					gems[at] = old
				end
			elseif f.part == "rune" and not fixed[f.send.slot .. f.i] and not (f.rune.limit and used[f.rune.name]) then
				local item = items.items[f.slot.selItemId]
				if f.from ~= item then
					f.from, f.new = item, new_item(item)
					f.new.runes[f.i] = f.rune.name
					f.new:UpdateRunes()
					f.new:BuildAndParseRaw()
				end
				try({ repSlotName = f.send.slot, repItem = f.new }, 1, { kind = "rune", en = f.rune.name, old = f.send.old, slot = f.send.slot, item = f.send.item }, function()
					f.new.id = f.slot.selItemId
					items.items[f.slot.selItemId] = f.new
					fixed[f.send.slot .. f.i], used[f.rune.name] = true, true
				end)
			end
		end
		for _, p in ipairs(ascendancy_pairs(spec, asc)) do nodes(p.add, p.ids, { p.a, p.b }, { id = tostring(p.a.id), en = p.a.dn, also = tostring(p.b.id), alsoEn = p.b.dn, ascendancy = true }) end
		if not best then break end
		best.apply()
		fixed.sent = best.sent
	end
	-- le build reprend son état d'origine : les autres questions portent sur lui
	open_build(last)
end

main = __mainObject__.main
send(0, { ready = true })
for line in lines do
	local q = json.decode(line)
	if q then
		local ok, r = pcall(function() if q.cmd == "load" then return load(q) end (q.cmd == "plan" and plan or solve)(q.id, q) return { done = true } end)
		send(q.id, ok and r or { error = tostring(r) })
	end
end
