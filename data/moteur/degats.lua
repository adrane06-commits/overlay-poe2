-- Dégâts du build importé, calculés par le vrai moteur de Path of Building (dossier voisin, licence MIT), sans fenêtre ni Internet.
-- Lancé par src/main/damage.ts. Une demande JSON par ligne en entrée ; les réponses commencent par « @@ », tout le reste est ignoré.
--   {"cmd":"load","id":1,"xml":"…","spec":1,"skills":1,"items":1}  → les compétences et leurs dégâts
--   {"cmd":"solve","id":2,"group":9}                               → les meilleures améliorations, par morceaux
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
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken", "ManaCost", "LifeCost", "ReqStr", "ReqDex", "ReqInt", "Str", "Dex", "Int" }
local HIT = { "TotalDPS", "AverageDamage", "Speed", "CritChance", "CritMultiplier", "HitChance", "IgniteDPS", "BleedDPS", "PoisonDPS", "CullingDPS", "TotalDotDPS" }

local function num(v) return type(v) == "number" and v == v and v < math.huge and v > -math.huge and v or 0 end
local function dps(o) return num(o.CombinedDPS) + num(o.Minion and o.Minion.CombinedDPS) end
local function pick(o, keys) local t = {} for _, k in ipairs(keys) do t[k] = num(o[k]) end return t end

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

local function load(q)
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

--- Les solutions testées une par une : {gain, …}. « full » refait le calcul complet pour montrer ce qui change à côté.
local function solve(id, q)
	use(q.group)
	local calc, base = build.calcsTab:GetMiscCalculator()
	local before, spec, items = dps(base), build.spec, build.itemsTab
	local fast = function(over) return dps(calc(over, false, nil, true)) end
	local function report(part, found, keep)
		table.sort(found, function(a, b) if a.rate ~= b.rate then return a.rate > b.rate end return a.key < b.key end)
		local out, seen = {}, {}
		for _, f in ipairs(found) do
			if #out == keep then break end
			if not seen[f.same or f.key] then
				seen[f.same or f.key] = true
				if f.on then f.on() end
				local o = calc(f.over, false)
				if f.off then f.off() end
				f.send.after, f.send.now = dps(o), pick(o, KEYS)
				out[#out + 1] = f.send
			end
		end
		send(id, { part = part, before = before, was = pick(base, KEYS), list = out })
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
		if gain > before * 0.002 then found[#found + 1] = { key = n.id, same = n.dn, rate = gain / #ids, over = { addNodes = add }, send = { id = tostring(n.id), en = n.dn, path = ids, ascendancy = n.ascendancyName and true or nil } } end
	end
	report("passive", found, 6)

	-- 2. soutiens : l'apport de chacun posé en plus, puis l'échange exact des meilleurs avec chaque soutien en place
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
				if gain > before * 0.002 then found[#found + 1] = { key = d.name .. at, same = d.gemFamily or d.name, rate = gain, on = function() gems[at] = new end, off = function() gems[at] = old end, send = { en = d.name, old = old and old.gemData.name or nil, lineage = d.grantedEffect.isLineage and true or nil, cond = b.cond } } end
			end
			::next::
		end
	end
	report("support", found, 9)

	-- 3. uniques, à valeurs moyennes, à la place de l'objet porté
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

	-- 4. runes : chacune à la place de chaque rune posée, ou dans une châsse vide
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
						if gain > before * 0.002 then found[#found + 1] = { key = name .. rune.name .. old, same = name .. (rune.label or rune.name):gsub("[%d%.%-%(%)]+", "#"), rate = gain, over = over, send = { en = rune.name, old = old, slot = name, item = item.title or item.baseName, corrupted = closed and true or nil } } end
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

main = __mainObject__.main
send(0, { ready = true })
for line in lines do
	local q = json.decode(line)
	if q then
		local ok, r = pcall(function() if q.cmd == "load" then return load(q) end solve(q.id, q) return { done = true } end)
		send(q.id, ok and r or { error = tostring(r) })
	end
end
