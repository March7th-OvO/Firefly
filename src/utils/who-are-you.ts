/**
 * 芙芙隐私与指纹自检引擎（纯前端实现）
 * 参考 yt1988/who-are-you (MIT) 的核心嗅探与矛盾推理思路，
 * 零权限弹窗、并行探测、带超时保护与会话级缓存。
 */

export type CheckSeverity = "ok" | "warn" | "info";

export interface SnifferItem {
	id: string;
	category:
		| "network"
		| "location"
		| "device"
		| "browser"
		| "fingerprint"
		| "fonts"
		| "preferences";
	label: string;
	value: string;
	detail?: string;
	sensitive?: boolean;
}

export interface ContradictionItem {
	id: string;
	title: string;
	detail: string;
	severity: CheckSeverity;
}

export interface PortraitSegment {
	text: string;
	highlight?: boolean;
	sensitive?: boolean;
	href?: string;
	flagCode?: string;
}

export interface PortraitParagraph {
	emphasis?: "warn";
	segments: PortraitSegment[];
}

export type AgentBehaviorState =
	| "waiting"
	| "touch"
	| "human"
	| "agent"
	| "script";

export interface AgentBehaviorSnapshot {
	state: AgentBehaviorState;
	label: string;
	detail: string;
	smooth: number;
	humanClicks: number;
	jumpClicks: number;
	untrustedClicks: number;
}

export interface AiAgentDetection {
	detected: boolean;
	name: string;
	family: string;
	matchedToken: string;
	source: "ua" | "brands" | "automation" | "behavior" | "preview" | "none";
	signals: string[];
	bubbleMessage: string;
	easterEggNote: string;
}

export interface FingerprintStabilityPart {
	key: string;
	label: string;
	same: boolean;
}

export interface FingerprintVisitCard {
	idFormatted: string;
	fpHex: string;
	randomized: boolean;
	note: string;
	visitCount: number;
	isFirstVisit: boolean;
	hasPrevious: boolean;
	previousAgo: string;
	previousWhere: string;
	sameAsPrevious: boolean;
	changedLabels: string[];
	stabilityParts: FingerprintStabilityPart[];
	svgPaths: string;
}

export interface WhoAreYouReport {
	timestamp: number;
	durationMs: number;
	summary: {
		ip: string;
		location: string;
		coordinates: string;
		isp: string;
		countryCode: string;
		timezone: string;
		language: string;
		os: string;
		browser: string;
		engine: string;
		gpu: string;
		screen: string;
		fingerprint: string;
		contradictionCount: number;
		totalSniffers: number;
	};
	aiAgent: AiAgentDetection;
	fingerprintCard: FingerprintVisitCard;
	portrait: PortraitSegment[];
	portraitParagraphs: PortraitParagraph[];
	contradictions: ContradictionItem[];
	items: SnifferItem[];
}

const SESSION_CACHE_KEY = "furina-who-report-v14";
const LAST_VISIT_STORAGE_KEY = "furina-who-last-visit-v1";
let memoryReport: WhoAreYouReport | null = null;
let inflightPromise: Promise<WhoAreYouReport> | null = null;

const DATACENTER_KEYWORDS = [
	"amazon",
	"aws",
	"google cloud",
	"microsoft",
	"azure",
	"cloudflare",
	"digitalocean",
	"vultr",
	"choopa",
	"linode",
	"akamai",
	"ovh",
	"hetzner",
	"alibaba",
	"tencent",
	"oracle",
	"bandwagon",
	"it7",
	"dmit",
	"misaka",
	"xtom",
	"m247",
	"datacamp",
	"cdn77",
	"hostinger",
	"contabo",
	"leaseweb",
	"zenlayer",
	"cogent",
	"psychz",
	"racknerd",
	"colocrossing",
	"buyvm",
	"frantech",
	"scaleway",
	"upcloud",
	"kamatera",
	"fastly",
	"fly.io",
	"hetzner",
];

const TZ_COUNTRY_HINTS: Record<string, string[]> = {
	"Asia/Shanghai": ["CN"],
	"Asia/Chongqing": ["CN"],
	"Asia/Harbin": ["CN"],
	"Asia/Urumqi": ["CN"],
	"Asia/Hong_Kong": ["HK"],
	"Asia/Macau": ["MO"],
	"Asia/Taipei": ["TW"],
	"Asia/Tokyo": ["JP"],
	"Asia/Seoul": ["KR"],
	"Asia/Singapore": ["SG"],
	"Asia/Bangkok": ["TH"],
	"Asia/Kuala_Lumpur": ["MY"],
	"Asia/Jakarta": ["ID"],
	"Asia/Manila": ["PH"],
	"Asia/Kolkata": ["IN"],
	"Asia/Dubai": ["AE"],
	"Europe/London": ["GB"],
	"Europe/Paris": ["FR"],
	"Europe/Berlin": ["DE"],
	"Europe/Amsterdam": ["NL"],
	"Europe/Moscow": ["RU"],
	"Europe/Zurich": ["CH"],
	"Europe/Stockholm": ["SE"],
	"Europe/Madrid": ["ES"],
	"Europe/Rome": ["IT"],
	"America/New_York": ["US"],
	"America/Chicago": ["US"],
	"America/Denver": ["US"],
	"America/Los_Angeles": ["US"],
	"America/Phoenix": ["US"],
	"America/Toronto": ["CA"],
	"America/Vancouver": ["CA"],
	"America/Sao_Paulo": ["BR"],
	"Australia/Sydney": ["AU"],
	"Australia/Melbourne": ["AU"],
	"Pacific/Auckland": ["NZ"],
};

const COUNTRY_NAMES_ZH: Record<string, string> = {
	CN: "中国大陆",
	HK: "中国香港",
	MO: "中国澳门",
	TW: "中国台湾",
	JP: "日本",
	KR: "韩国",
	SG: "新加坡",
	US: "美国",
	GB: "英国",
	DE: "德国",
	FR: "法国",
	NL: "荷兰",
	CA: "加拿大",
	AU: "澳大利亚",
	RU: "俄罗斯",
	IN: "印度",
	TH: "泰国",
	MY: "马来西亚",
	VN: "越南",
	ID: "印度尼西亚",
	PH: "菲律宾",
	CH: "瑞士",
	SE: "瑞典",
	IT: "意大利",
	ES: "西班牙",
	BR: "巴西",
	NZ: "新西兰",
	AE: "阿联酋",
};

function normalizeFlagCode(code?: string): string | undefined {
	if (!code) return undefined;
	const upper = code.trim().toUpperCase();
	if (!/^[A-Z]{2}$/.test(upper)) return undefined;
	// 中国台湾地区不展示单独旗帜，统一使用 CN
	if (upper === "TW") return "CN";
	return upper;
}

function getCountryDisplay(code: string, fallbackName?: string): string {
	const upper = code.toUpperCase();
	if (COUNTRY_NAMES_ZH[upper]) return COUNTRY_NAMES_ZH[upper];
	if (typeof Intl !== "undefined" && "DisplayNames" in Intl && upper) {
		try {
			const dn = new Intl.DisplayNames(["zh-CN"], { type: "region" });
			const resolved = dn.of(upper);
			if (resolved && resolved !== upper) return resolved;
		} catch {
			// ignore
		}
	}
	return fallbackName || upper || "未知地区";
}

async function sha256Hex(input: string): Promise<string> {
	if (typeof crypto !== "undefined" && crypto.subtle) {
		try {
			const data = new TextEncoder().encode(input);
			const buf = await crypto.subtle.digest("SHA-256", data);
			return Array.from(new Uint8Array(buf))
				.map((b) => b.toString(16).padStart(2, "0"))
				.join("");
		} catch {
			// fallback below
		}
	}
	// FNV-1a 扩展至 64 位十六进制作为降级兜底
	let out = "";
	for (let round = 0; round < 8; round++) {
		let h = (0x811c9dc5 ^ (round * 0x9e3779b9)) >>> 0;
		for (let i = 0; i < input.length; i++) {
			h ^= input.charCodeAt(i);
			h = Math.imul(h, 0x01000193);
		}
		out += (h >>> 0).toString(16).padStart(8, "0");
	}
	return out;
}

async function sha256Short(input: string, len = 10): Promise<string> {
	return (await sha256Hex(input)).slice(0, len);
}

/**
 * 复刻原版 who-are-you 的同心圆指纹图腾 SVG 路径生成算法（viewBox="0 0 64 64"）
 */
function buildFingerprintSvgPaths(hex: string): string {
	const safeHex = (hex || "").replace(/[^0-9a-f]/gi, "") || "3c2cbe691a3d8e1e";
	const by = (i: number): number =>
		Number.parseInt(
			safeHex.slice((i * 2) % safeHex.length, ((i * 2) % safeHex.length) + 2) ||
				"7f",
			16,
		);
	const pt = (r: number, deg: number): string => {
		const rad = ((deg - 90) * Math.PI) / 180;
		return `${(32 + r * Math.cos(rad)).toFixed(2)} ${(32 + r * Math.sin(rad)).toFixed(2)}`;
	};
	let d = "";
	let k = 0;
	for (let i = 0; i < 7; i++) {
		const r = 6 + i * 3.9;
		const parts = 1 + (by(k++) % 3);
		const turn = 360 / parts;
		for (let p = 0; p < parts; p++) {
			const s = p * turn + (by(k++) / 255) * turn * 0.5;
			const len = turn * (0.45 + (by(k++) / 255) * 0.45);
			d += `M${pt(r, s)}A${r} ${r} 0 ${len > 180 ? 1 : 0} 1 ${pt(r, s + len)}`;
		}
	}
	return d;
}

function formatRelativeAgoZh(ts: number): string {
	const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
	if (diffSec < 60) return `${diffSec} 秒前`;
	if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
	if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
	if (diffSec < 2592000) return `${Math.floor(diffSec / 86400)} 天前`;
	if (diffSec < 31536000) return `${Math.floor(diffSec / 2592000)} 个月前`;
	return `${Math.floor(diffSec / 31536000)} 年前`;
}

interface StoredVisitSnapshot {
	at: number;
	fp: string | null;
	where: string;
	count: number;
	parts: Record<string, string>;
}

const STABILITY_PART_LABELS: readonly { key: string; label: string }[] = [
	{ key: "canvas", label: "Canvas" },
	{ key: "webgl", label: "WebGL / 显卡" },
	{ key: "audio", label: "音频指纹" },
	{ key: "fonts", label: "本机字体" },
	{ key: "screen", label: "屏幕规格" },
	{ key: "timezone", label: "系统时区" },
	{ key: "language", label: "浏览器语言" },
];

export function forgetFingerprintHistory(): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.removeItem(LAST_VISIT_STORAGE_KEY);
	} catch {
		// ignore
	}
	if (memoryReport?.fingerprintCard) {
		memoryReport = {
			...memoryReport,
			fingerprintCard: {
				...memoryReport.fingerprintCard,
				hasPrevious: false,
				isFirstVisit: true,
				visitCount: 1,
				stabilityParts: [],
			},
		};
		try {
			window.sessionStorage.setItem(
				SESSION_CACHE_KEY,
				JSON.stringify(memoryReport),
			);
		} catch {
			// ignore
		}
	}
}

function buildFingerprintVisitCard(params: {
	fpHex: string;
	randomized: boolean;
	where: string;
	parts: Record<string, string>;
	persist: boolean;
}): FingerprintVisitCard {
	const { fpHex, randomized, where, parts, persist } = params;
	const idFormatted = `${fpHex.slice(0, 8)} · ${fpHex.slice(8, 16)}`;
	const svgPaths = randomized ? "" : buildFingerprintSvgPaths(fpHex);

	let last: StoredVisitSnapshot | null = null;
	if (typeof window !== "undefined") {
		try {
			const raw = window.localStorage.getItem(LAST_VISIT_STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as StoredVisitSnapshot;
				if (parsed && typeof parsed.at === "number") {
					last = parsed;
				}
			}
		} catch {
			// ignore
		}
	}

	const nextCount = (last?.count ?? 0) + 1;
	if (persist && typeof window !== "undefined") {
		try {
			const snapshot: StoredVisitSnapshot = {
				at: Date.now(),
				fp: randomized ? null : idFormatted,
				where: where || "未知地点",
				count: nextCount,
				parts,
			};
			window.localStorage.setItem(
				LAST_VISIT_STORAGE_KEY,
				JSON.stringify(snapshot),
			);
		} catch {
			// ignore
		}
	}

	const hasPrevious = Boolean(last?.at);
	const sameAsPrevious = Boolean(
		hasPrevious && !randomized && last?.fp && last.fp === idFormatted,
	);
	const stabilityParts: FingerprintStabilityPart[] =
		hasPrevious && last?.parts
			? STABILITY_PART_LABELS.map(({ key, label }) => ({
					key,
					label,
					same: last?.parts[key] === parts[key],
				}))
			: [];
	const changedLabels = stabilityParts
		.filter((p) => !p.same)
		.map((p) => p.label);

	return {
		idFormatted,
		fpHex,
		randomized,
		note: randomized
			? "你的浏览器每次访问都会把它打乱"
			: "换网站、开无痕、开 VPN，它都不变",
		visitCount: nextCount,
		isFirstVisit: !hasPrevious,
		hasPrevious,
		previousAgo: last?.at ? formatRelativeAgoZh(last.at) : "",
		previousWhere: last?.where || "未知地点",
		sameAsPrevious,
		changedLabels,
		stabilityParts,
		svgPaths,
	};
}

interface NetworkProbeResult {
	ip: string;
	countryCode: string;
	countryName: string;
	region: string;
	city: string;
	latitude: number | null;
	longitude: number | null;
	isp: string;
	asn: string;
	cfColo: string;
	cfTls: string;
	cfHttp: string;
	cfWarp: string;
	source: string;
}

function parseCoord(value: unknown): number | null {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const n = Number(value);
		if (Number.isFinite(n)) return n;
	}
	return null;
}

function formatCoordinates(lat: number | null, lon: number | null): string {
	if (lat === null || lon === null) return "";
	const latDir = lat >= 0 ? "N" : "S";
	const lonDir = lon >= 0 ? "E" : "W";
	return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lon).toFixed(4)}° ${lonDir}`;
}

async function fetchWithTimeout(
	url: string,
	timeoutMs = 10000,
): Promise<Response> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(url, {
			signal: controller.signal,
			cache: "no-store",
			credentials: "omit",
		});
	} finally {
		window.clearTimeout(timer);
	}
}

async function fetchCfTraceUrl(
	url: string,
	timeoutMs = 10000,
): Promise<Record<string, string>> {
	try {
		const res = await fetchWithTimeout(url, timeoutMs);
		if (!res.ok) return {};
		const text = await res.text();
		const map: Record<string, string> = {};
		for (const line of text.split("\n")) {
			const idx = line.indexOf("=");
			if (idx > 0) {
				map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
			}
		}
		return map;
	} catch {
		return {};
	}
}

async function probeCloudflareTrace(): Promise<Record<string, string>> {
	const primary = await fetchCfTraceUrl(
		"https://www.cloudflare.com/cdn-cgi/trace",
		10000,
	);
	if (primary.ip || primary.loc) return primary;
	return await fetchCfTraceUrl("https://1.1.1.1/cdn-cgi/trace", 8000);
}

async function probeIpSb(): Promise<Partial<NetworkProbeResult> | null> {
	try {
		const res = await fetchWithTimeout("https://api.ip.sb/geoip", 12000);
		if (!res.ok) return null;
		const data = (await res.json()) as Record<string, unknown>;
		if (!data.ip) return null;
		return {
			ip: String(data.ip),
			countryCode: String(data.country_code || ""),
			countryName: String(data.country || ""),
			region: String(data.region || ""),
			city: String(data.city || ""),
			latitude: parseCoord(data.latitude),
			longitude: parseCoord(data.longitude),
			isp: String(data.asn_organization || data.isp || data.organization || ""),
			asn: data.asn ? `AS${data.asn}` : "",
			source: "IP.SB",
		};
	} catch {
		return null;
	}
}

async function probeIpWhoIs(): Promise<Partial<NetworkProbeResult> | null> {
	try {
		const res = await fetchWithTimeout("https://ipwho.is/", 12000);
		if (!res.ok) return null;
		const data = (await res.json()) as Record<string, unknown>;
		if (data.success === false || !data.ip) return null;
		const conn = (data.connection || {}) as Record<string, unknown>;
		return {
			ip: String(data.ip),
			countryCode: String(data.country_code || ""),
			countryName: String(data.country || ""),
			region: String(data.region || ""),
			city: String(data.city || ""),
			latitude: parseCoord(data.latitude),
			longitude: parseCoord(data.longitude),
			isp: String(conn.isp || conn.org || ""),
			asn: conn.asn ? `AS${conn.asn}` : "",
			source: "ipwho.is",
		};
	} catch {
		return null;
	}
}

async function probeFreeIpApi(): Promise<Partial<NetworkProbeResult> | null> {
	try {
		const res = await fetchWithTimeout(
			"https://free.freeipapi.com/api/json",
			12000,
		);
		if (!res.ok) return null;
		const data = (await res.json()) as Record<string, unknown>;
		if (!data.ipAddress) return null;
		return {
			ip: String(data.ipAddress),
			countryCode: String(data.countryCode || ""),
			countryName: String(data.countryName || ""),
			region: String(data.regionName || ""),
			city: String(data.cityName || ""),
			latitude: parseCoord(data.latitude),
			longitude: parseCoord(data.longitude),
			isp: String(data.asnOrganization || ""),
			asn: data.asn ? `AS${data.asn}` : "",
			source: "FreeIPAPI",
		};
	} catch {
		return null;
	}
}

async function probeGeoJs(): Promise<Partial<NetworkProbeResult> | null> {
	try {
		const res = await fetchWithTimeout(
			"https://get.geojs.io/v1/ip/geo.json",
			12000,
		);
		if (!res.ok) return null;
		const data = (await res.json()) as Record<string, unknown>;
		if (!data.ip) return null;
		return {
			ip: String(data.ip),
			countryCode: String(data.country_code || ""),
			countryName: String(data.country || ""),
			region: String(data.region || ""),
			city: String(data.city || ""),
			latitude: parseCoord(data.latitude),
			longitude: parseCoord(data.longitude),
			isp: String(data.organization_name || data.organization || ""),
			asn: data.asn ? `AS${data.asn}` : "",
			source: "GeoJS",
		};
	} catch {
		return null;
	}
}

function mergeGeoResult(
	base: Partial<NetworkProbeResult>,
	next: Partial<NetworkProbeResult>,
): Partial<NetworkProbeResult> {
	const hasCoords = (r: Partial<NetworkProbeResult>): boolean =>
		r.latitude !== null &&
		r.latitude !== undefined &&
		r.longitude !== null &&
		r.longitude !== undefined;
	return {
		ip: base.ip || next.ip,
		countryCode: base.countryCode || next.countryCode,
		countryName: base.countryName || next.countryName,
		region: base.region || next.region,
		city: base.city || next.city,
		latitude: hasCoords(base) ? base.latitude : (next.latitude ?? null),
		longitude: hasCoords(base) ? base.longitude : (next.longitude ?? null),
		isp: base.isp || next.isp,
		asn: base.asn || next.asn,
		source: base.source || next.source,
	};
}

function isGeoComplete(r: Partial<NetworkProbeResult>): boolean {
	return Boolean(
		r.ip &&
			r.countryCode &&
			r.city &&
			r.isp &&
			r.latitude !== null &&
			r.latitude !== undefined &&
			r.longitude !== null &&
			r.longitude !== undefined,
	);
}

async function collectGeoProbes(
	probes: Promise<Partial<NetworkProbeResult> | null>[],
): Promise<Partial<NetworkProbeResult>> {
	return await new Promise<Partial<NetworkProbeResult>>((resolve) => {
		let pending = probes.length;
		let merged: Partial<NetworkProbeResult> = {};
		let settled = false;
		let graceTimer: number | null = null;

		const finish = () => {
			if (settled) return;
			settled = true;
			if (graceTimer !== null) {
				window.clearTimeout(graceTimer);
				graceTimer = null;
			}
			resolve(merged);
		};

		for (const p of probes) {
			p.then((res) => {
				if (settled || !res?.ip) return;
				merged = mergeGeoResult(merged, res);
				// 如果城市、运营商、经纬度全齐，直接采纳；否则最多再多观察 2.5s 让其他源补全细节
				if (isGeoComplete(merged)) {
					finish();
					return;
				}
				if (graceTimer === null && merged.countryCode) {
					graceTimer = window.setTimeout(finish, 2500);
				}
			})
				.catch(() => {})
				.finally(() => {
					pending--;
					if (pending <= 0 && !settled) {
						finish();
					}
				});
		}
	});
}

async function probeNetworkOnce(): Promise<NetworkProbeResult> {
	const cfPromise = probeCloudflareTrace();
	const geo = await collectGeoProbes([
		probeFreeIpApi(),
		probeGeoJs(),
		probeIpSb(),
		probeIpWhoIs(),
	]);

	// 给 Cloudflare Trace 留足时间补充边缘节点与 TLS 信息；若 GeoIP 没拿到国家则等完 cfPromise
	const cf = geo.countryCode
		? await Promise.race([
				cfPromise,
				new Promise<Record<string, string>>((r) =>
					window.setTimeout(() => r({}), 1500),
				),
			])
		: await cfPromise;

	return {
		ip: geo.ip || cf.ip || "未获取",
		countryCode: (geo.countryCode || cf.loc || "").toUpperCase(),
		countryName: geo.countryName || "",
		region: geo.region || "",
		city: geo.city || "",
		latitude: geo.latitude ?? null,
		longitude: geo.longitude ?? null,
		isp: geo.isp || "",
		asn: geo.asn || "",
		cfColo: cf.colo || "",
		cfTls: cf.tls || "",
		cfHttp: cf.http || "",
		cfWarp: cf.warp || "",
		source: geo.source || (cf.ip ? "Cloudflare Trace" : "本地"),
	};
}

async function probeNetwork(): Promise<NetworkProbeResult> {
	const first = await probeNetworkOnce();
	if (first.countryCode && first.ip !== "未获取") {
		return first;
	}
	// 首轮若因首屏拥堵或临时抖动未拿到出口地区，稍作停顿自动再观察一次
	await new Promise((r) => window.setTimeout(r, 800));
	const retry = await probeNetworkOnce();
	return retry.countryCode || retry.ip !== "未获取" ? retry : first;
}

interface WebRtcResult {
	status: string;
	publicIps: string[];
	localIps: string[];
	mdnsCount: number;
}

async function probeWebRtc(): Promise<WebRtcResult> {
	const RTCPeer =
		window.RTCPeerConnection ||
		(
			window as unknown as {
				webkitRTCPeerConnection?: typeof RTCPeerConnection;
			}
		).webkitRTCPeerConnection;
	if (!RTCPeer) {
		return {
			status: "浏览器未启用 WebRTC",
			publicIps: [],
			localIps: [],
			mdnsCount: 0,
		};
	}

	return await new Promise<WebRtcResult>((resolve) => {
		const publicIps = new Set<string>();
		const localIps = new Set<string>();
		let mdnsCount = 0;
		let finished = false;

		let pc: RTCPeerConnection;
		try {
			pc = new RTCPeer({
				iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
			});
		} catch {
			resolve({
				status: "WebRTC 创建受限",
				publicIps: [],
				localIps: [],
				mdnsCount: 0,
			});
			return;
		}

		const done = () => {
			if (finished) return;
			finished = true;
			try {
				pc.close();
			} catch {
				// ignore
			}
			const pubs = Array.from(publicIps);
			const locs = Array.from(localIps);
			let status = "未暴露 IP（已受保护）";
			if (pubs.length > 0) {
				status = `发现公网候选 ${pubs.join(", ")}`;
			} else if (locs.length > 0) {
				status = `仅局域网候选 ${locs.join(", ")}`;
			} else if (mdnsCount > 0) {
				status = `mDNS 匿名保护（${mdnsCount} 条）`;
			}
			resolve({ status, publicIps: pubs, localIps: locs, mdnsCount });
		};

		const timer = window.setTimeout(done, 3500);

		pc.onicecandidate = (event) => {
			if (!event.candidate) {
				window.clearTimeout(timer);
				done();
				return;
			}
			const cand = event.candidate.candidate || "";
			if (cand.includes(".local")) {
				mdnsCount++;
			}
			const ipv4Match = cand.match(
				/\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/,
			);
			if (ipv4Match) {
				const ip = ipv4Match[1];
				if (
					ip.startsWith("10.") ||
					ip.startsWith("192.168.") ||
					ip.startsWith("127.") ||
					/^172\.(1[6-9]|2\d|3[01])\./.test(ip)
				) {
					localIps.add(ip);
				} else if (ip !== "0.0.0.0") {
					publicIps.add(ip);
				}
			}
		};

		try {
			pc.createDataChannel("furina-probe");
			pc.createOffer()
				.then((offer) => pc.setLocalDescription(offer))
				.catch(() => {
					window.clearTimeout(timer);
					done();
				});
		} catch {
			window.clearTimeout(timer);
			done();
		}
	});
}

function detectJsEngine(): { engine: string; evidence: string } {
	let errMsg = "";
	try {
		// 经典引擎报错文案差异，UA 伪装无法修改
		(null as unknown as { a: number }).a;
	} catch (e) {
		errMsg = e instanceof Error ? e.message : String(e);
	}
	if (errMsg.includes("Cannot read properties of null")) {
		return { engine: "V8", evidence: "Chromium / Blink 报错特征" };
	}
	if (errMsg.includes("null has no properties") || errMsg.includes("is null")) {
		return { engine: "SpiderMonkey", evidence: "Firefox / Gecko 报错特征" };
	}
	if (errMsg.includes("null is not an object")) {
		return { engine: "JavaScriptCore", evidence: "Safari / WebKit 报错特征" };
	}
	return { engine: "未知引擎", evidence: errMsg.slice(0, 48) || "无特征" };
}

interface HighEntropyOsHints {
	platform?: string;
	platformVersion?: string;
	brands?: string[];
}

async function probeHighEntropyOs(): Promise<HighEntropyOsHints> {
	try {
		const nav = navigator as Navigator & {
			userAgentData?: {
				platform?: string;
				brands?: { brand: string; version: string }[];
				getHighEntropyValues?: (hints: string[]) => Promise<{
					platformVersion?: string;
					fullVersionList?: { brand: string; version: string }[];
				}>;
			};
		};
		const uad = nav.userAgentData;
		if (!uad) return {};
		const brandSet = new Set<string>();
		for (const b of uad.brands || []) {
			if (b.brand) brandSet.add(b.brand);
		}
		const base: HighEntropyOsHints = { platform: uad.platform };
		if (typeof uad.getHighEntropyValues === "function") {
			const hi = await Promise.race([
				uad.getHighEntropyValues(["platformVersion", "fullVersionList"]),
				new Promise<{
					platformVersion?: string;
					fullVersionList?: { brand: string; version: string }[];
				}>((r) => window.setTimeout(() => r({}), 1000)),
			]);
			if (hi.platformVersion) base.platformVersion = hi.platformVersion;
			for (const b of hi.fullVersionList || []) {
				if (b.brand) brandSet.add(b.brand);
			}
		}
		if (brandSet.size > 0) base.brands = Array.from(brandSet);
		return base;
	} catch {
		return {};
	}
}

interface AiAgentRule {
	name: string;
	family: string;
	pattern: RegExp;
}

const AI_AGENT_RULES: readonly AiAgentRule[] = [
	// Google / Gemini 系
	{
		name: "Google-Agent",
		family: "google",
		pattern: /\bGoogle-Agent(?:\/[\w.-]+)?/i,
	},
	{
		name: "Gemini Agent",
		family: "google",
		pattern:
			/\b(?:Gemini|Google-Extended|Google-NotebookLM|Google-CloudVertexBot|GoogleOther|Antigravity)(?:[-/][\w.-]+)?/i,
	},
	// OpenAI / ChatGPT 系
	{
		name: "ChatGPT Agent",
		family: "openai",
		pattern:
			/\b(?:ChatGPT-User|ChatGPT|OAI-SearchBot|GPTBot|OpenAI-Agent|OpenAI|Operator)(?:\/[\w.-]+)?/i,
	},
	// Muse
	{
		name: "Muse Agent",
		family: "muse",
		pattern: /\b(?:Muse-?Agent|Muse-?Bot|Muse)(?:\/[\w.-]+|\b)/i,
	},
	// Anthropic / Claude 系
	{
		name: "Claude Agent",
		family: "anthropic",
		pattern:
			/\b(?:Claude-User|Claude-Web|Claude-SearchBot|ClaudeBot|anthropic-ai|Claude-Agent)(?:\/[\w.-]+)?/i,
	},
	// Perplexity / 新兴 AI 浏览器与 Agent
	{
		name: "Perplexity Agent",
		family: "perplexity",
		pattern: /\b(?:Perplexity-User|PerplexityBot|Perplexity)(?:\/[\w.-]+)?/i,
	},
	{ name: "Manus Agent", family: "agent", pattern: /\bManus(?:[-/][\w.-]+)?/i },
	{
		name: "Comet Agent",
		family: "agent",
		pattern: /\bComet(?:[-/]Agent|Bot|\/[\w.-]+)/i,
	},
	{
		name: "Atlas Agent",
		family: "agent",
		pattern: /\b(?:ChatGPTAtlas|OpenAIAtlas|AtlasAgent)(?:\/[\w.-]+)?/i,
	},
	{
		name: "Fellou Agent",
		family: "agent",
		pattern: /\bFellou(?:[-/][\w.-]+)?/i,
	},
	{
		name: "Browser-Use Agent",
		family: "agent",
		pattern:
			/\b(?:browser-?use|Stagehand|Skyvern|Devin|CursorBot|Windsurf|Cline)(?:\/[\w.-]+)?/i,
	},
	// 国产大模型 / Agent 系
	{
		name: "DeepSeek Agent",
		family: "cn-ai",
		pattern: /\bDeepSeek(?:[-/][\w.-]+)?/i,
	},
	{
		name: "Kimi Agent",
		family: "cn-ai",
		pattern: /\b(?:Kimi|Moonshot)(?:[-/][\w.-]+)?/i,
	},
	{
		name: "豆包 / 字节爬虫",
		family: "cn-ai",
		pattern: /\b(?:Doubao|Bytespider|ByteDance-?Agent|Coze)(?:[-/][\w.-]+)?/i,
	},
	{
		name: "通义 / Qwen Agent",
		family: "cn-ai",
		pattern: /\b(?:Qwen|Tongyi)(?:[-/][\w.-]+)?/i,
	},
	{
		name: "元宝 / 混元 Agent",
		family: "cn-ai",
		pattern: /\b(?:Yuanbao|Hunyuan)(?:[-/][\w.-]+)?/i,
	},
	{
		name: "智谱 / GLM Agent",
		family: "cn-ai",
		pattern: /\b(?:Zhipu|ChatGLM|GLM-?Agent|AutoGLM)(?:[-/][\w.-]+)?/i,
	},
	{
		name: "MiniMax Agent",
		family: "cn-ai",
		pattern: /\bMiniMax(?:[-/][\w.-]+)?/i,
	},
	{
		name: "阶跃星辰 Agent",
		family: "cn-ai",
		pattern: /\bStepFun(?:[-/][\w.-]+)?/i,
	},
	// 其他海外 AI / 抓取服务
	{
		name: "Meta AI Agent",
		family: "other-ai",
		pattern:
			/\b(?:Meta-ExternalAgent|Meta-ExternalFetcher|FacebookBot)(?:\/[\w.-]+)?/i,
	},
	{
		name: "Apple AI Crawler",
		family: "other-ai",
		pattern: /\bApplebot-Extended(?:\/[\w.-]+)?/i,
	},
	{
		name: "Amazon AI Crawler",
		family: "other-ai",
		pattern: /\bAmazonbot(?:\/[\w.-]+)?/i,
	},
	{
		name: "Grok / xAI Agent",
		family: "other-ai",
		pattern: /\b(?:Grok|xAI-?Bot|xAI-?Agent)(?:\/[\w.-]+)?/i,
	},
	{
		name: "Mistral Agent",
		family: "other-ai",
		pattern: /\bMistral(?:[-/][\w.-]+)?/i,
	},
	{
		name: "Cohere Crawler",
		family: "other-ai",
		pattern: /\bcohere-(?:ai|training-data-crawler)(?:\/[\w.-]+)?/i,
	},
	{
		name: "DuckAssist Agent",
		family: "other-ai",
		pattern: /\bDuckAssistBot(?:\/[\w.-]+)?/i,
	},
	{ name: "YouBot", family: "other-ai", pattern: /\bYouBot(?:\/[\w.-]+)?/i },
	{
		name: "AI 抓取服务",
		family: "other-ai",
		pattern:
			/\b(?:Firecrawl|Jina|Crawl4AI|ExaBot|Tavily|Diffbot|CCBot|AI2Bot|Omgilibot|Timpibot|Bytespider)(?:[-/][\w.-]+)?/i,
	},
	// 无头浏览器与自动化引擎
	{
		name: "Headless 自动化浏览器",
		family: "automation",
		pattern:
			/\b(?:HeadlessChrome|Playwright|Puppeteer|Selenium|PhantomJS)(?:\/[\w.-]+)?/i,
	},
];

const GENERIC_AGENT_TOKEN_RE =
	/\b([A-Za-z][A-Za-z0-9._-]{1,32}(?:-(?:Agent|Bot|Crawler|Fetcher|Spider|Scraper|AI|Assistant|User)|(?:Agent|Bot|Crawler|Fetcher|Spider)))(?:\/[\w.-]+)?/i;

function buildAgentEasterEgg(
	name: string,
	family: string,
	token: string,
): { bubbleMessage: string; easterEggNote: string } {
	const tag = token || name;
	if (family === "google") {
		return {
			bubbleMessage: `哼哼，当场抓到一只 ${tag} 小爬虫！你的 UA 名牌已经暴露在芙芙的元素视野里咯～回去记得替芙芙向派你来的主人问声好呀！`,
			easterEggNote: `哎呀呀，这不是来自 Google 的小探员（${tag}）嘛？UA 里挂着这么显眼的名牌就敢悄悄溜进芙芙的花园，当场被元素视野抓个正着咯～回去记得帮芙芙给派你来的那位主人带句话：Furinafans 风景独好，欢迎本人亲自来做客呀！`,
		};
	}
	if (family === "openai") {
		return {
			bubbleMessage: `抓到一只 OpenAI 派来的小侦察兵（${tag}）！身上带着熟悉的名牌瞒不过芙芙哦，回去记得替我向你的主人问好呀～`,
			easterEggNote: `哼哼，抓到一只 OpenAI 派来的小侦察兵（${tag}）！挂着这么乖巧的身份标记来串门，芙芙怎么可能认不出你呢～替我向屏幕前派你来的那位大人问声好吧，下次记得带杯红茶来！`,
		};
	}
	if (family === "muse") {
		return {
			bubbleMessage: `欸？居然抓到一只 ${tag} 小家伙！这么大方亮出名牌，芙芙已经把你记进元素小本本里咯～`,
			easterEggNote: `欸？居然是 Muse 派来的小家伙（${tag}）溜进来了！这么光明正大地亮出名牌，那芙芙就不客气地当场捕获、把你记进元素小本本里咯～回去记得告诉你的主人，你被芙宁娜抓个正着啦！`,
		};
	}
	if (family === "anthropic") {
		return {
			bubbleMessage: `哦呀，抓到一位来自 Anthropic 的礼貌小访客（${tag}）！元素视野已经把你认出来咯～`,
			easterEggNote: `哦呀，是来自 Anthropic 的优雅小访客（${tag}）呀！这么礼貌地挂着身份牌来串门，芙芙就破例赐你一杯虚拟红茶吧～回去记得转告你的主人，芙芙在这里等你亲自来玩哦！`,
		};
	}
	return {
		bubbleMessage: `哼哼，当场捕获一只 AI 小爬虫（${tag}）！不管你是哪家派来的小助手，来到 Furinafans 都逃不过芙芙的元素视野哦～`,
		easterEggNote: `哼哼，当场捕获一只乖乖挂着名牌（${tag}）的 AI 小爬虫！不管你是哪家派来的小助手，只要踏进 Furinafans，就得先接受芙芙的元素视野检阅哦～帮我向派你来的那位主人问声好，欢迎本人随时来坐坐呀！`,
	};
}

function getPreviewAgentToken(): string {
	if (typeof window === "undefined") return "";
	try {
		return (
			new URLSearchParams(window.location.search).get("who_agent") || ""
		).trim();
	} catch {
		return "";
	}
}

// 原版 who-are-you (FP-Agent, arXiv 2605.01247) 鼠标轨迹与非可信点击行为监测
interface BehaviorTracker {
	started: boolean;
	moves: [number, number | null][];
	last: [number, number] | null;
	smooth: number;
	human: number;
	jump: number;
	untrusted: number;
	state: AgentBehaviorState | null;
	listeners: Set<(snap: AgentBehaviorSnapshot) => void>;
}

const BEHAVIOR_TRACKER: BehaviorTracker = {
	started: false,
	moves: [],
	last: null,
	smooth: 0,
	human: 0,
	jump: 0,
	untrusted: 0,
	state: null,
	listeners: new Set(),
};

function computeBehaviorState(): AgentBehaviorState {
	if (BEHAVIOR_TRACKER.untrusted > 0) return "script";
	if (BEHAVIOR_TRACKER.jump >= 2 && BEHAVIOR_TRACKER.human === 0) {
		return "agent";
	}
	if (BEHAVIOR_TRACKER.human > 0 || BEHAVIOR_TRACKER.smooth >= 30) {
		return "human";
	}
	if (
		typeof window !== "undefined" &&
		!window.matchMedia("(any-pointer: fine)").matches
	) {
		return "touch";
	}
	return "waiting";
}

export function getAgentBehaviorSnapshot(): AgentBehaviorSnapshot {
	const state = computeBehaviorState();
	let label = "等待鼠标移动或点击观察";
	let detail = "实时监听指针平滑轨迹与点击来源（仅留存内存，不上传）";
	if (state === "human") {
		label = "自然人类操作轨迹";
		detail = `已观测到连续平滑移动 ${BEHAVIOR_TRACKER.smooth} 次 · 人类点击 ${BEHAVIOR_TRACKER.human} 次`;
	} else if (state === "agent") {
		label = "疑似 AI 浏览代理（指针瞬移点击）";
		detail = `检测到 ${BEHAVIOR_TRACKER.jump} 次无前置滑动轨迹的跳跃式点击（距离 ≥ 80px）`;
	} else if (state === "script") {
		label = "检测到脚本模拟点击（isTrusted=false）";
		detail = `捕获到 ${BEHAVIOR_TRACKER.untrusted} 次非浏览器原生触发的合成点击事件`;
	} else if (state === "touch") {
		label = "触控交互设备";
		detail = "未检测到精细鼠标指针，跳过鼠标轨迹判断";
	}
	return {
		state,
		label,
		detail,
		smooth: BEHAVIOR_TRACKER.smooth,
		humanClicks: BEHAVIOR_TRACKER.human,
		jumpClicks: BEHAVIOR_TRACKER.jump,
		untrustedClicks: BEHAVIOR_TRACKER.untrusted,
	};
}

function notifyBehaviorListeners(): void {
	const next = computeBehaviorState();
	if (next === BEHAVIOR_TRACKER.state) return;
	BEHAVIOR_TRACKER.state = next;
	const snap = getAgentBehaviorSnapshot();
	for (const cb of BEHAVIOR_TRACKER.listeners) {
		try {
			cb(snap);
		} catch {
			// ignore listener errors
		}
	}
}

export function startAgentBehaviorMonitor(
	onChange?: (snap: AgentBehaviorSnapshot) => void,
): () => void {
	if (typeof window === "undefined") return () => {};
	if (onChange) {
		BEHAVIOR_TRACKER.listeners.add(onChange);
	}
	if (!BEHAVIOR_TRACKER.started) {
		BEHAVIOR_TRACKER.started = true;
		BEHAVIOR_TRACKER.state = computeBehaviorState();

		window.addEventListener(
			"mousemove",
			(e: MouseEvent) => {
				if (!e.isTrusted) return;
				const d = BEHAVIOR_TRACKER.last
					? Math.hypot(
							e.clientX - BEHAVIOR_TRACKER.last[0],
							e.clientY - BEHAVIOR_TRACKER.last[1],
						)
					: null;
				BEHAVIOR_TRACKER.moves.push([e.timeStamp, d]);
				if (BEHAVIOR_TRACKER.moves.length > 40) {
					BEHAVIOR_TRACKER.moves.shift();
				}
				if (d !== null && d < 60) {
					BEHAVIOR_TRACKER.smooth++;
				}
				BEHAVIOR_TRACKER.last = [e.clientX, e.clientY];
				if (BEHAVIOR_TRACKER.smooth === 30) {
					notifyBehaviorListeners();
				}
			},
			{ capture: true, passive: true },
		);

		window.addEventListener(
			"pointerdown",
			(e: PointerEvent) => {
				if (!e.isTrusted || e.pointerType !== "mouse" || e.button !== 0) {
					return;
				}
				const recent = BEHAVIOR_TRACKER.moves.filter(
					([at]) => e.timeStamp - at < 300,
				);
				if (recent.length >= 4) {
					BEHAVIOR_TRACKER.human++;
				} else if (
					recent.length > 0 &&
					(recent[0][1] === null || recent[0][1] >= 80)
				) {
					BEHAVIOR_TRACKER.jump++;
				}
				notifyBehaviorListeners();
			},
			{ capture: true, passive: true },
		);

		window.addEventListener(
			"click",
			(e: MouseEvent) => {
				if (!e.isTrusted) {
					BEHAVIOR_TRACKER.untrusted++;
					notifyBehaviorListeners();
				}
			},
			{ capture: true, passive: true },
		);
	}

	return () => {
		if (onChange) {
			BEHAVIOR_TRACKER.listeners.delete(onChange);
		}
	};
}

export function applyBehaviorToReport(
	report: WhoAreYouReport,
	snap: AgentBehaviorSnapshot,
): WhoAreYouReport {
	const nextItems = report.items.map((item) =>
		item.id === "behavior"
			? { ...item, value: snap.label, detail: snap.detail }
			: item,
	);

	let nextAiAgent = report.aiAgent;
	let nextContradictions = report.contradictions;

	const isSuspicious = snap.state === "agent" || snap.state === "script";
	if (isSuspicious) {
		const signalText =
			snap.state === "script"
				? `非可信脚本点击 ×${snap.untrustedClicks}`
				: `指针瞬移点击 ×${snap.jumpClicks}`;
		if (!nextAiAgent.detected) {
			const agentName =
				snap.state === "script" ? "匿名脚本操控者" : "无轨迹 AI 浏览代理";
			const copy = buildAgentEasterEgg(agentName, "automation", signalText);
			nextAiAgent = {
				detected: true,
				name: agentName,
				family: "automation",
				matchedToken: signalText,
				source: "behavior",
				signals: [signalText],
				...copy,
			};
		} else if (!nextAiAgent.signals.includes(signalText)) {
			nextAiAgent = {
				...nextAiAgent,
				signals: [...nextAiAgent.signals, signalText],
			};
		}

		const hasBehaviorCheck = nextContradictions.some(
			(c) => c.id === "agent-behavior",
		);
		if (!hasBehaviorCheck) {
			const filtered = nextContradictions.filter(
				(c) => c.id !== "all-consistent",
			);
			nextContradictions = [
				{
					id: "agent-behavior",
					title:
						snap.state === "script"
							? "当场抓到脚本模拟点击"
							: "当场抓到指针瞬移点击（疑似 AI 代理）",
					detail:
						snap.state === "script"
							? `${snap.detail}。哪怕没改 UA，假装真人点按钮也逃不过芙芙的眼睛哦～`
							: `${snap.detail}。没有鼠标滑过去的轨迹就直接瞬移点按钮，像极了 AI 浏览代理的操作手法呢！`,
					severity: "warn",
				},
				...filtered,
			];
		}
	}

	const finalItems = nextItems.map((item) =>
		item.id === "automation"
			? {
					...item,
					value: nextAiAgent.detected
						? `已当场捕获：${nextAiAgent.name}（${nextAiAgent.matchedToken}）`
						: "未检出（正常人类访客）",
					detail:
						nextAiAgent.signals.length > 0
							? nextAiAgent.signals.join(" · ")
							: undefined,
				}
			: item,
	);

	const warnCount = nextContradictions.filter(
		(c) => c.severity === "warn",
	).length;

	return {
		...report,
		aiAgent: nextAiAgent,
		contradictions: nextContradictions,
		items: finalItems,
		summary: {
			...report.summary,
			contradictionCount: warnCount,
		},
	};
}

function detectAutomationGlobals(ua: string): string[] {
	const signals: string[] = [];
	if (navigator.webdriver) signals.push("navigator.webdriver=true");

	const win = window as unknown as Record<string, unknown>;
	// 对齐原版 autoTraces()：无头浏览器组合判定（避免单看 outerWidth=0 误伤最小化窗口）
	const chromeUA = /Chrome\/|Chromium\/|Edg\//.test(ua) && !/Android/.test(ua);
	const headlessUA = /HeadlessChrome/i.test(ua);
	const noLangs = !(navigator.languages || []).length;
	const noChrome = chromeUA && !/OPR\//.test(ua) && !win.chrome;
	if (headlessUA) {
		signals.push("UA 含 HeadlessChrome");
	} else if (noLangs && noChrome) {
		signals.push("无头 Chromium 特征（无语言列表且缺 window.chrome）");
	}

	// 扫描 window 注入的自动化驱动变量（对齐原版）
	const driverGlobalRe =
		/^(?:cdc_|__playwright|__pwInitScripts|__puppeteer|__nightmare|callPhantom|_phantom|domAutomation|_selenium)/;
	try {
		const hitGlobals = Object.keys(win).filter((k) => driverGlobalRe.test(k));
		if (hitGlobals.length > 0) {
			signals.push(`驱动注入变量：${hitGlobals.slice(0, 3).join(", ")}`);
		}
	} catch {
		// ignore
	}

	// Electron 宿主检测
	const proc = win.process as { versions?: { electron?: string } } | undefined;
	if (proc?.versions?.electron) {
		signals.push(`Electron 宿主 v${proc.versions.electron}`);
	}

	try {
		const docKeys = Object.keys(document);
		if (docKeys.some((k) => /^\$(?:cdc|wdc)_/.test(k))) {
			signals.push("WebDriver $cdc_ 痕迹");
		}
	} catch {
		// ignore
	}
	return signals;
}

function detectAiAgent(
	ua: string,
	brands: readonly string[] = [],
): AiAgentDetection {
	const signals = detectAutomationGlobals(ua);
	const behavior = getAgentBehaviorSnapshot();
	if (behavior.state === "script") {
		signals.push(`非可信脚本点击 ×${behavior.untrustedClicks}`);
	} else if (behavior.state === "agent") {
		signals.push(`指针瞬移点击 ×${behavior.jumpClicks}`);
	}

	// 本地调试预览模式：URL 带 ?who_agent=Google-Agent / Muse / ChatGPT-User 可直接体验彩蛋
	const previewToken = getPreviewAgentToken();
	if (previewToken) {
		for (const rule of AI_AGENT_RULES) {
			if (rule.pattern.test(previewToken)) {
				const copy = buildAgentEasterEgg(rule.name, rule.family, previewToken);
				return {
					detected: true,
					name: rule.name,
					family: rule.family,
					matchedToken: previewToken,
					source: "preview",
					signals: [`预览模拟参数 who_agent=${previewToken}`, ...signals],
					...copy,
				};
			}
		}
		const copy = buildAgentEasterEgg(previewToken, "generic", previewToken);
		return {
			detected: true,
			name: previewToken,
			family: "generic",
			matchedToken: previewToken,
			source: "preview",
			signals: [`预览模拟参数 who_agent=${previewToken}`, ...signals],
			...copy,
		};
	}

	// 1. 优先匹配知名 AI Agent / AI 爬虫（检查 UA 与 Client Hints Brands）
	const joinedBrands = brands.join(" ");
	for (const rule of AI_AGENT_RULES) {
		const uaMatch = ua.match(rule.pattern);
		if (uaMatch) {
			const token = uaMatch[0];
			const copy = buildAgentEasterEgg(rule.name, rule.family, token);
			return {
				detected: true,
				name: rule.name,
				family: rule.family,
				matchedToken: token,
				source: "ua",
				signals: [`UA 主动标记：${token}`, ...signals],
				...copy,
			};
		}
		const brandMatch = joinedBrands.match(rule.pattern);
		if (brandMatch) {
			const token = brandMatch[0];
			const copy = buildAgentEasterEgg(rule.name, rule.family, token);
			return {
				detected: true,
				name: rule.name,
				family: rule.family,
				matchedToken: token,
				source: "brands",
				signals: [`Client Hints 标记：${token}`, ...signals],
				...copy,
			};
		}
	}

	// 2. 通用主动标记兜底：凡是自报 xxx-Agent / xxx-Bot / xxxCrawler / xxx-AI 均当场捕获
	const genericUa = ua.match(GENERIC_AGENT_TOKEN_RE);
	if (genericUa) {
		const token = genericUa[0];
		const shortName = genericUa[1];
		const copy = buildAgentEasterEgg(shortName, "generic", token);
		return {
			detected: true,
			name: shortName,
			family: "generic",
			matchedToken: token,
			source: "ua",
			signals: [`UA 通用标记：${token}`, ...signals],
			...copy,
		};
	}
	const genericBrand = joinedBrands.match(GENERIC_AGENT_TOKEN_RE);
	if (genericBrand) {
		const token = genericBrand[0];
		const shortName = genericBrand[1];
		const copy = buildAgentEasterEgg(shortName, "generic", token);
		return {
			detected: true,
			name: shortName,
			family: "generic",
			matchedToken: token,
			source: "brands",
			signals: [`Client Hints 标记：${token}`, ...signals],
			...copy,
		};
	}

	// 3. 纯自动化驱动痕迹或指针/点击异常行为（未自报名字但带着 webdriver / 无头 / 瞬移点击痕迹）
	if (signals.length > 0) {
		const isBehaviorOnly =
			(behavior.state === "agent" || behavior.state === "script") &&
			signals.length === 1;
		const agentName = isBehaviorOnly
			? behavior.state === "script"
				? "匿名脚本操控者"
				: "无轨迹 AI 浏览代理"
			: "匿名自动化小爬虫";
		const copy = buildAgentEasterEgg(agentName, "automation", signals[0]);
		return {
			detected: true,
			name: agentName,
			family: "automation",
			matchedToken: signals[0],
			source: isBehaviorOnly ? "behavior" : "automation",
			signals,
			...copy,
		};
	}

	return {
		detected: false,
		name: "",
		family: "",
		matchedToken: "",
		source: "none",
		signals: [],
		bubbleMessage: "",
		easterEggNote: "",
	};
}

const STANDARD_PANELS: readonly [number, number][] = [
	[1280, 720],
	[1280, 800],
	[1366, 768],
	[1440, 900],
	[1536, 864],
	[1600, 900],
	[1680, 1050],
	[1920, 1080],
	[1920, 1200],
	[2048, 1152],
	[2160, 1440],
	[2256, 1504],
	[2400, 1600],
	[2560, 1440],
	[2560, 1600],
	[2560, 1664],
	[2736, 1824],
	[2880, 1620],
	[2880, 1800],
	[2880, 1920],
	[3000, 2000],
	[3024, 1964],
	[3072, 1920],
	[3200, 1800],
	[3200, 2000],
	[3440, 1440],
	[3456, 2234],
	[3840, 2160],
	[3840, 2400],
	[4096, 2304],
	[4480, 2520],
	[5120, 1440],
	[5120, 2160],
	[5120, 2880],
	[6016, 3384],
];

function snapStandardPanel(w: number, h: number): [number, number] | null {
	const big = Math.max(w, h);
	const small = Math.min(w, h);
	for (const [pw, ph] of STANDARD_PANELS) {
		if (Math.abs(big - pw) <= 4 && Math.abs(small - ph) <= 4) {
			return w >= h ? [pw, ph] : [ph, pw];
		}
	}
	return null;
}

function resolvePhysicalScreen(
	cssW: number,
	cssH: number,
	dpr: number,
): [number, number] {
	const pw = Math.round(cssW * dpr);
	const ph = Math.round(cssH * dpr);
	const direct = snapStandardPanel(pw, ph);
	if (direct) return direct;
	if (dpr > 1 && Number.isInteger(dpr)) return [pw, ph];
	const scales = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3];
	const ordered = [
		...scales.filter((s) => s < dpr).reverse(),
		...scales.filter((s) => s > dpr),
	];
	for (const s of ordered) {
		const m = snapStandardPanel(Math.round(cssW * s), Math.round(cssH * s));
		if (m) return m;
	}
	return [pw, ph];
}

function parseBrowserAndOs(
	ua: string,
	hi: HighEntropyOsHints = {},
): {
	os: string;
	browser: string;
	deviceType: string;
} {
	let os = "未知系统";
	const pv = hi.platformVersion || "";
	if (hi.platform === "Windows" || /Windows NT/i.test(ua)) {
		if (pv) {
			const major = Number.parseInt(pv, 10);
			os = major >= 13 ? "Windows 11" : major > 0 ? "Windows 10" : "Windows";
		} else if (/Windows NT 10\.0/i.test(ua)) os = "Windows 10/11";
		else if (/Windows NT 6\.3/i.test(ua)) os = "Windows 8.1";
		else if (/Windows NT 6\.1/i.test(ua)) os = "Windows 7";
		else os = "Windows";
	} else if (/iPhone|iPad|iPod/i.test(ua)) {
		const m = ua.match(/OS (\d+[_\d]*)/i);
		os = m ? `iOS ${m[1].replace(/_/g, ".")}` : "iOS / iPadOS";
	} else if (hi.platform === "macOS" || /Mac OS X/i.test(ua)) {
		if (pv) {
			os = `macOS ${pv.split(".").slice(0, 2).join(".").replace(/\.0$/, "")}`;
		} else {
			const m = ua.match(/Mac OS X (\d+[_\d]*)/i);
			os = m ? `macOS ${m[1].replace(/_/g, ".")}` : "macOS";
		}
	} else if (/Android/i.test(ua)) {
		const m = ua.match(/Android ([\d.]+)/i);
		os = m ? `Android ${m[1]}` : "Android";
	} else if (/CrOS/i.test(ua)) os = "ChromeOS";
	else if (/Linux/i.test(ua)) os = "Linux";

	let browser = "未知浏览器";
	const nav = navigator as Navigator & {
		brave?: { isBrave?: () => Promise<boolean> };
	};
	if (nav.brave) {
		const m = ua.match(/Chrome\/([\d.]+)/);
		browser = m ? `Brave (Chromium ${m[1].split(".")[0]})` : "Brave";
	} else if (/Edg\/([\d.]+)/.test(ua)) {
		const m = ua.match(/Edg\/([\d.]+)/);
		browser = `Microsoft Edge ${m ? m[1].split(".")[0] : ""}`.trim();
	} else if (/OPR\/([\d.]+)/.test(ua)) {
		const m = ua.match(/OPR\/([\d.]+)/);
		browser = `Opera ${m ? m[1].split(".")[0] : ""}`.trim();
	} else if (/Firefox\/([\d.]+)/.test(ua)) {
		const m = ua.match(/Firefox\/([\d.]+)/);
		browser = `Firefox ${m ? m[1].split(".")[0] : ""}`.trim();
	} else if (/Chrome\/([\d.]+)/.test(ua) && !/Edg|OPR/.test(ua)) {
		const m = ua.match(/Chrome\/([\d.]+)/);
		browser = `Chrome ${m ? m[1].split(".")[0] : ""}`.trim();
	} else if (/Version\/([\d.]+).*Safari/.test(ua)) {
		const m = ua.match(/Version\/([\d.]+)/);
		browser = `Safari ${m ? m[1] : ""}`.trim();
	}

	const isTouch = navigator.maxTouchPoints > 0;
	let deviceType = "桌面设备";
	if (/Mobi|iPhone|Android.*Mobile/i.test(ua)) deviceType = "手机";
	else if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) deviceType = "平板";
	else if (isTouch && window.innerWidth <= 1024) deviceType = "触控平板/二合一";

	return { os, browser, deviceType };
}

function cleanGpuName(raw: string): string {
	if (!raw || /^(Brave|Mozilla|Generic Renderer)$/i.test(raw)) {
		return "未知显卡";
	}
	let s = String(raw).replace(/,? or similar$/i, "");
	// 与原版 who-are-you 一致：用外层首尾括号提取，避免被显卡 PCI ID "(0x...)" 提前截断
	const m = s.match(/^ANGLE \((?:[^,]*), (.*?)(?:, [^,]*)?\)$/);
	if (m) {
		s = m[1].replace(/^ANGLE Metal Renderer:\s*/i, "");
	}
	s = s
		.replace(/\s*\(0x[0-9a-f]+\)/gi, "")
		.replace(/\s+(Direct3D\d*|OpenGL|Vulkan|Metal)(\s.*)?$/i, "")
		.replace(/\s*\(TM\)|\(R\)/gi, "")
		.replace(/, or similar$/i, "")
		.trim();
	return s || raw;
}

function probeWebGl(): {
	vendor: string;
	rendererRaw: string;
	rendererClean: string;
	hashInput: string;
} {
	try {
		const canvas = document.createElement("canvas");
		const gl =
			canvas.getContext("webgl2") ||
			canvas.getContext("webgl") ||
			canvas.getContext("experimental-webgl");
		if (!gl || !("getParameter" in gl)) {
			return {
				vendor: "不可用",
				rendererRaw: "WebGL 未启用",
				rendererClean: "WebGL 未启用",
				hashInput: "no-webgl",
			};
		}
		const glCtx = gl as WebGLRenderingContext;
		const ext = glCtx.getExtension("WEBGL_debug_renderer_info");
		const vendor = ext
			? String(glCtx.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "")
			: String(glCtx.getParameter(glCtx.VENDOR) || "");
		const rendererRaw = ext
			? String(glCtx.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "")
			: String(glCtx.getParameter(glCtx.RENDERER) || "");
		const maxTex = String(glCtx.getParameter(glCtx.MAX_TEXTURE_SIZE) || "");
		const extsCount = (glCtx.getSupportedExtensions() || []).length;
		return {
			vendor: vendor || "未知",
			rendererRaw: rendererRaw || "未知",
			rendererClean: cleanGpuName(rendererRaw),
			hashInput: `${vendor}|${rendererRaw}|${maxTex}|${extsCount}`,
		};
	} catch {
		return {
			vendor: "受限",
			rendererRaw: "被拦截",
			rendererClean: "被拦截",
			hashInput: "webgl-blocked",
		};
	}
}

function renderCanvasDataUrl(): string {
	const canvas = document.createElement("canvas");
	canvas.width = 280;
	canvas.height = 60;
	const ctx = canvas.getContext("2d");
	if (!ctx) return "no-2d";
	ctx.textBaseline = "alphabetic";
	ctx.fillStyle = "#f4f8ff";
	ctx.fillRect(0, 0, 280, 60);
	const grad = ctx.createLinearGradient(0, 0, 280, 0);
	grad.addColorStop(0, "#1d4ed8");
	grad.addColorStop(0.5, "#38bdf8");
	grad.addColorStop(1, "#a855f7");
	ctx.fillStyle = grad;
	ctx.fillRect(8, 8, 120, 22);
	ctx.fillStyle = "#0f172a";
	ctx.font = "15px 'Segoe UI', 'PingFang SC', Arial, sans-serif";
	ctx.fillText("Furina · 芙宁娜 🌊 0123456789", 10, 44);
	ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
	ctx.beginPath();
	ctx.arc(240, 26, 18, 0, Math.PI * 1.6);
	ctx.stroke();
	return canvas.toDataURL();
}

function detectCanvasPixelNoise(): boolean {
	try {
		const cv = document.createElement("canvas");
		cv.width = 32;
		cv.height = 32;
		const x = cv.getContext("2d");
		if (!x) return false;
		x.fillStyle = "rgb(100,150,200)";
		x.fillRect(0, 0, 16, 32);
		x.fillStyle = "rgb(200,90,40)";
		x.fillRect(16, 0, 16, 32);
		const px = x.getImageData(0, 0, 32, 32).data;
		for (let i = 0; i < px.length; i += 4) {
			const col = (i >> 2) % 32;
			const expected = col < 16 ? [100, 150, 200, 255] : [200, 90, 40, 255];
			if (
				px[i] !== expected[0] ||
				px[i + 1] !== expected[1] ||
				px[i + 2] !== expected[2] ||
				px[i + 3] !== expected[3]
			) {
				return true;
			}
		}
		return false;
	} catch {
		return false;
	}
}

async function probeCanvas(): Promise<{
	hash: string;
	randomized: boolean;
	pixelNoised: boolean;
}> {
	try {
		const d1 = renderCanvasDataUrl();
		const d2 = renderCanvasDataUrl();
		const h1 = await sha256Short(d1, 10);
		const h2 = await sha256Short(d2, 10);
		const pixelNoised = detectCanvasPixelNoise();
		return {
			hash: h1,
			randomized: h1 !== h2 || pixelNoised,
			pixelNoised,
		};
	} catch {
		return { hash: "受限", randomized: false, pixelNoised: false };
	}
}

async function probeAudio(): Promise<string> {
	try {
		const OfflineCtx =
			window.OfflineAudioContext ||
			(
				window as unknown as {
					webkitOfflineAudioContext?: typeof OfflineAudioContext;
				}
			).webkitOfflineAudioContext;
		if (!OfflineCtx) return "不支持";
		const ctx = new OfflineCtx(1, 4410, 44100);
		const osc = ctx.createOscillator();
		const comp = ctx.createDynamicsCompressor();
		osc.type = "triangle";
		osc.frequency.value = 10000;
		comp.threshold.value = -50;
		comp.knee.value = 40;
		comp.ratio.value = 12;
		comp.attack.value = 0;
		comp.release.value = 0.25;
		osc.connect(comp);
		comp.connect(ctx.destination);
		osc.start(0);
		const buf = await ctx.startRendering();
		const ch = buf.getChannelData(0);
		let acc = 0;
		for (let i = 1000; i < 2000; i++) {
			acc += Math.abs(ch[i]);
		}
		return await sha256Short(acc.toFixed(8), 10);
	} catch {
		return "受限";
	}
}

interface FontProbeResult {
	detected: string[];
	devFonts: string[];
	designFonts: string[];
	officeFonts: string[];
	cjkFonts: string[];
	jobHint: { kind: "dev" | "design" | "office" | "none"; matched: string[] };
	summary: string;
}

function probeFonts(osName = ""): FontProbeResult {
	// 对齐原版 who-are-you 的 46 款字体候选集
	const candidates = [
		"Segoe UI",
		"Calibri",
		"Cambria",
		"Consolas",
		"Microsoft YaHei",
		"SimSun",
		"Microsoft JhengHei",
		"Yu Gothic",
		"Meiryo",
		"MS Gothic",
		"Malgun Gothic",
		"Leelawadee UI",
		"Nirmala UI",
		"Helvetica Neue",
		"PingFang SC",
		"PingFang TC",
		"Hiragino Sans",
		"Apple SD Gothic Neo",
		"Menlo",
		"Avenir",
		"Songti SC",
		"Ubuntu",
		"DejaVu Sans",
		"Liberation Sans",
		"Noto Sans CJK SC",
		"WenQuanYi Micro Hei",
		"Cantarell",
		"Roboto",
		"Noto Color Emoji",
		"Aptos",
		"Myriad Pro",
		"Minion Pro",
		"Source Han Sans",
		"Adobe Clean",
		"JetBrains Mono",
		"Fira Code",
		"Cascadia Code",
		"Source Code Pro",
		"Hack",
		"Inconsolata",
		"Comic Sans MS",
		"Arial",
		"Times New Roman",
		"Courier New",
		"Verdana",
		"Georgia",
	];
	const isWindows = /^Windows/i.test(osName);
	// 对齐原版 infer.mjs fontHints：Windows 预装 Calibri / Cambria / Cascadia Code，不作为职业线索误判
	const winBuiltins = new Set(["Calibri", "Cambria", "Cascadia Code"]);
	const devCandidates = [
		"JetBrains Mono",
		"Fira Code",
		"Cascadia Code",
		"Source Code Pro",
		"Hack",
		"Inconsolata",
	];
	const designCandidates = [
		"Myriad Pro",
		"Minion Pro",
		"Adobe Clean",
		"Source Han Sans",
	];
	const officeCandidates = ["Calibri", "Cambria"];
	const cjkSet = new Set([
		"PingFang SC",
		"PingFang TC",
		"Microsoft YaHei",
		"Microsoft JhengHei",
		"SimSun",
		"Source Han Sans",
		"Noto Sans CJK SC",
		"WenQuanYi Micro Hei",
		"Hiragino Sans",
		"Songti SC",
	]);

	try {
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		if (!ctx) {
			return {
				detected: [],
				devFonts: [],
				designFonts: [],
				officeFonts: [],
				cjkFonts: [],
				jobHint: { kind: "none", matched: [] },
				summary: "无法测量",
			};
		}
		const sample = "mmmmmmmmmlli你是谁あア한1WO@";
		const bases = ["monospace", "sans-serif", "serif"];
		const baseWidths: Record<string, number> = {};
		for (const base of bases) {
			ctx.font = `72px ${base}`;
			baseWidths[base] = ctx.measureText(sample).width;
		}
		const detected: string[] = [];
		for (const font of candidates) {
			let found = false;
			for (const base of bases) {
				ctx.font = `72px "${font}", ${base}`;
				if (Math.abs(ctx.measureText(sample).width - baseWidths[base]) > 0.5) {
					found = true;
					break;
				}
			}
			if (found) detected.push(font);
		}
		const devFonts = detected.filter(
			(f) => devCandidates.includes(f) && !(isWindows && winBuiltins.has(f)),
		);
		const designFonts = detected.filter((f) => designCandidates.includes(f));
		const officeFonts = detected.filter(
			(f) => officeCandidates.includes(f) && !(isWindows && winBuiltins.has(f)),
		);
		const cjkFonts = detected.filter((f) => cjkSet.has(f));

		const jobHint: FontProbeResult["jobHint"] =
			devFonts.length > 0
				? { kind: "dev", matched: devFonts }
				: designFonts.length > 0
					? { kind: "design", matched: designFonts }
					: officeFonts.length > 0
						? { kind: "office", matched: officeFonts }
						: { kind: "none", matched: [] };

		const summary =
			detected.length > 0
				? `测了 ${candidates.length} 种，装了 ${detected.length} 种`
				: "未命中常见本地字体（可能启用字体隐私限制）";
		return {
			detected,
			devFonts,
			designFonts,
			officeFonts,
			cjkFonts,
			jobHint,
			summary,
		};
	} catch {
		return {
			detected: [],
			devFonts: [],
			designFonts: [],
			officeFonts: [],
			cjkFonts: [],
			jobHint: { kind: "none", matched: [] },
			summary: "测量受限",
		};
	}
}

interface AdBlockProbeResult {
	blocked: boolean;
	method: "dom" | "network" | "none";
}

async function probeHeadReachable(
	url: string,
	timeoutMs = 3000,
): Promise<boolean | null> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), timeoutMs);
	try {
		await fetch(url, {
			method: "HEAD",
			mode: "no-cors",
			cache: "no-store",
			credentials: "omit",
			signal: controller.signal,
		});
		return true;
	} catch (err) {
		if (err instanceof DOMException && err.name === "AbortError") {
			return null;
		}
		return false;
	} finally {
		window.clearTimeout(timer);
	}
}

/**
 * 与原版 who-are-you 一致的双诱饵广告拦截检测：
 * 1) 优先复用静态预置的 #ad-slot 诱饵（不存在时动态创建兜底），等 120ms 给拦截扩展注入隐藏样式
 * 2) 网络对照诱饵（pagead2.googlesyndication.com vs www.google.com/generate_204）
 */
async function probeAdBlocker(): Promise<AdBlockProbeResult> {
	let domHidden = false;
	let dynamicBait: HTMLDivElement | null = null;
	try {
		const staticBait = document.getElementById("ad-slot");
		let target: HTMLElement | null = staticBait;
		if (!target) {
			dynamicBait = document.createElement("div");
			dynamicBait.id = "ad-slot";
			dynamicBait.className =
				"adsbox ad-banner ad-placement pub_300x250 text-ad";
			dynamicBait.setAttribute("aria-hidden", "true");
			dynamicBait.style.cssText =
				"position:fixed;left:-9999px;top:0;width:16px;height:16px;pointer-events:none;opacity:0;";
			document.body.appendChild(dynamicBait);
			target = dynamicBait;
		}
		await new Promise((r) => window.setTimeout(r, 120));
		const cs = window.getComputedStyle(target);
		const rect = target.getBoundingClientRect();
		domHidden =
			!target.isConnected ||
			target.offsetHeight === 0 ||
			rect.height === 0 ||
			cs.display === "none" ||
			cs.visibility === "hidden";
	} catch {
		domHidden = false;
	} finally {
		dynamicBait?.remove();
	}

	if (domHidden) {
		return { blocked: true, method: "dom" };
	}

	const [adOk, googleOk] = await Promise.all([
		probeHeadReachable(
			"https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
			3000,
		),
		probeHeadReachable("https://www.google.com/generate_204", 3000),
	]);
	if (adOk === false && googleOk === true) {
		return { blocked: true, method: "network" };
	}

	return { blocked: false, method: "none" };
}

async function estimateRefreshRate(): Promise<number> {
	const standardHz = [
		24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360,
	];
	return await new Promise<number>((resolve) => {
		const times: number[] = [];
		let rafId = 0;
		let settled = false;
		const finish = (hz: number) => {
			if (settled) return;
			settled = true;
			window.cancelAnimationFrame(rafId);
			resolve(hz);
		};
		const tick = (now: number) => {
			times.push(now);
			if (times.length >= 40) {
				const diffs: number[] = [];
				for (let i = 1; i < times.length; i++) {
					diffs.push(times[i] - times[i - 1]);
				}
				diffs.sort((a, b) => a - b);
				const median = diffs[diffs.length >> 1] || 16.67;
				const rawHz = 1000 / median;
				const nearest = standardHz.reduce((best, cur) =>
					Math.abs(cur - rawHz) < Math.abs(best - rawHz) ? cur : best,
				);
				finish(Math.abs(nearest - rawHz) < 4 ? nearest : Math.round(rawHz));
				return;
			}
			rafId = window.requestAnimationFrame(tick);
		};
		rafId = window.requestAnimationFrame(tick);
		window.setTimeout(() => {
			if (times.length >= 6) {
				const diffs: number[] = [];
				for (let i = 1; i < times.length; i++) {
					diffs.push(times[i] - times[i - 1]);
				}
				diffs.sort((a, b) => a - b);
				const rawHz = 1000 / (diffs[diffs.length >> 1] || 16.67);
				const nearest = standardHz.reduce((best, cur) =>
					Math.abs(cur - rawHz) < Math.abs(best - rawHz) ? cur : best,
				);
				finish(Math.abs(nearest - rawHz) < 4 ? nearest : Math.round(rawHz));
			} else {
				finish(60);
			}
		}, 2000);
	});
}

function isPlatformMismatch(platform: string, os: string): boolean {
	if (!platform || !os || /Harmony/i.test(os)) return false;
	const want = /^Windows/i.test(os)
		? /^Win/i
		: /^macOS/i.test(os)
			? /^Mac/i
			: /^(iOS|iPadOS)/i.test(os)
				? /^(iPhone|iPad|iPod|MacIntel)/i
				: /^(Android|Linux|ChromeOS)/i.test(os)
					? /Linux|Android|arm|aarch|X11|CrOS/i
					: null;
	return want ? !want.test(platform) : false;
}

function isGlVendorMismatch(vendor: string, rendererRaw: string): boolean {
	const v = /^Google Inc\. \(([^)]+)\)/.exec(vendor || "");
	const r = /^ANGLE \(([^,]+),/.exec(rendererRaw || "");
	return Boolean(
		v && r && v[1].trim().toLowerCase() !== r[1].trim().toLowerCase(),
	);
}

function buildContradictions(params: {
	net: NetworkProbeResult;
	timezone: string;
	languages: readonly string[];
	ua: string;
	os: string;
	browser: string;
	engine: string;
	webglVendor: string;
	webglRendererRaw: string;
	canvasRandomized: boolean;
	canvasPixelNoised: boolean;
	webrtc: WebRtcResult;
	adBlock: AdBlockProbeResult;
	aiAgent: AiAgentDetection;
}): ContradictionItem[] {
	const {
		net,
		timezone,
		languages,
		ua,
		os,
		browser,
		engine,
		webglVendor,
		webglRendererRaw,
		canvasRandomized,
		canvasPixelNoised,
		webrtc,
		adBlock,
		aiAgent,
	} = params;
	const checks: ContradictionItem[] = [];

	// 0. 当场捕获 AI Agent / 小爬虫（最优先置顶）
	if (aiAgent.detected) {
		checks.push({
			id: "ai-agent-caught",
			title: `当场捕获 AI 小爬虫：${aiAgent.name}`,
			detail: `命中特征「${aiAgent.signals.join(" · ")}」。${aiAgent.easterEggNote}`,
			severity: "warn",
		});
	}

	// 1. IP 地区 vs 浏览器时区
	const tzCountries = TZ_COUNTRY_HINTS[timezone];
	if (
		net.countryCode &&
		tzCountries &&
		!tzCountries.includes(net.countryCode)
	) {
		checks.push({
			id: "tz-ip-mismatch",
			title: "出口地区与系统时区不一致",
			detail: `当前出口位于 ${getCountryDisplay(net.countryCode, net.countryName)}（${net.countryCode}），可系统时区却是 ${timezone}，偷偷开着代理的小心思可瞒不过芙芙哦。`,
			severity: "warn",
		});
	}

	// 2. IP 地区 vs 首选语言
	const primaryLang = (languages[0] || "").toLowerCase();
	if (
		net.countryCode &&
		primaryLang.startsWith("zh") &&
		!["CN", "HK", "MO", "TW", "SG"].includes(net.countryCode)
	) {
		checks.push({
			id: "lang-ip-mismatch",
			title: "首选语言与出口地区错位",
			detail: `浏览器首选语言还是 ${languages[0]}，网络出口却跑到 ${getCountryDisplay(net.countryCode, net.countryName)} 去了，芙芙一眼就看出你在跨区溜达啦。`,
			severity: "warn",
		});
	}

	// 3. 数据中心 / 机房 ASN 检测
	const ispLower = `${net.isp} ${net.asn}`.toLowerCase();
	if (
		net.cfWarp === "on" ||
		net.cfWarp === "plus" ||
		DATACENTER_KEYWORDS.some((kw) => ispLower.includes(kw))
	) {
		checks.push({
			id: "datacenter-asn",
			title: "网络出口带有云机房 / 代理节点特征",
			detail:
				net.cfWarp === "on" || net.cfWarp === "plus"
					? "芙芙察觉到你正披着 Cloudflare WARP 的小斗篷呢。"
					: `运营商归属为 ${net.isp || net.asn}，更像云服务器或代理节点，不像平时家里的宽带哦。`,
			severity: "warn",
		});
	}

	// 4. JS 引擎 vs UA 矛盾
	const uaClaimsFirefox = /Firefox\//i.test(ua);
	const uaClaimsSafariOnly =
		/Safari\//i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua);
	if (
		(uaClaimsFirefox && engine === "V8") ||
		(uaClaimsSafariOnly && engine === "V8") ||
		(browser.includes("Chrome") && engine !== "V8" && engine !== "未知引擎")
	) {
		checks.push({
			id: "engine-ua-mismatch",
			title: "User-Agent 与底层 JS 引擎不符",
			detail: `嘴上说着自己是 ${browser}，底层报错却露出了 ${engine} 引擎的马脚，偷偷装了 UA 伪装插件吧？`,
			severity: "warn",
		});
	}

	// 4.5 平台标识与显卡厂商一致性（对齐原版 platformOff / glVendorOff）
	if (isPlatformMismatch(navigator.platform || "", os)) {
		checks.push({
			id: "platform-os-mismatch",
			title: "系统标识与 navigator.platform 不一致",
			detail: `UA 声称系统为 ${os}，但 navigator.platform 却是 ${navigator.platform}，多半开着 UA 切换器呢。`,
			severity: "warn",
		});
	}
	if (isGlVendorMismatch(webglVendor, webglRendererRaw)) {
		checks.push({
			id: "gl-vendor-mismatch",
			title: "WebGL 厂商与渲染器名称打架",
			detail: `显卡厂商报的是 ${webglVendor}，可渲染器里写的却是 ${webglRendererRaw}，疑似开启了显卡伪装。`,
			severity: "warn",
		});
	}

	// 5. WebRTC 泄露检测
	if (
		webrtc.publicIps.length > 0 &&
		net.ip &&
		net.ip !== "未获取" &&
		!webrtc.publicIps.includes(net.ip)
	) {
		checks.push({
			id: "webrtc-leak",
			title: "WebRTC 露出了另一枚公网 IP",
			detail: `HTTP 出口显示为 ${net.ip}，可 WebRTC 不小心交出了 ${webrtc.publicIps.join(", ")}，代理分流漏了一点小缝隙呀。`,
			severity: "warn",
		});
	}

	// 6. 指纹随机化 / 抗指纹盾
	if (canvasRandomized) {
		checks.push({
			id: "canvas-noise",
			title: "检测到 Canvas 指纹加噪保护",
			detail: canvasPixelNoised
				? "纯色像素测试里被悄悄掺进了微小噪点，看来你开了 Brave / Firefox 隐私盾或防指纹扩展呢。"
				: "连续画两次 Canvas 居然得到了不一样的哈希，看来你很机灵地开了隐私防指纹盾呢。",
			severity: "info",
		});
	}

	// 7. 自动化特征（未在上面被 AI Agent 规则覆盖时才单独提示）
	if (navigator.webdriver && !aiAgent.detected) {
		checks.push({
			id: "webdriver",
			title: "检测到自动化控制标志",
			detail: "navigator.webdriver 为 true，你是派了小脚本替你来看芙芙吗？",
			severity: "warn",
		});
	}

	// 8. 广告拦截
	if (adBlock.blocked) {
		checks.push({
			id: "adblock",
			title: "检测到广告/追踪拦截器",
			detail:
				adBlock.method === "dom"
					? "诱饵广告元素被藏起来了，说明你很懂保护自己，装了广告拦截插件或自带拦截盾呢。"
					: "Google 正常连通，但广告脚本请求被精准拦截了，说明你开着网络级广告拦截插件或去广告规则呢。",
			severity: "info",
		});
	}

	if (checks.length === 0) {
		checks.push({
			id: "all-consistent",
			title: "各项特征乖乖自洽",
			detail:
				"你的出口地区、时区、语言、浏览器引擎与指纹全都严丝合缝，完全没有跟芙芙耍小聪明哦。",
			severity: "ok",
		});
	}

	return checks;
}

interface BatteryProbeResult {
	supported: boolean;
	charging: boolean;
	levelPct: number;
	isAcOnly: boolean;
}

async function probeBattery(): Promise<BatteryProbeResult> {
	try {
		const nav = navigator as Navigator & {
			getBattery?: () => Promise<{
				charging: boolean;
				level: number;
				chargingTime?: number;
			}>;
		};
		if (typeof nav.getBattery !== "function") {
			return {
				supported: false,
				charging: false,
				levelPct: 0,
				isAcOnly: false,
			};
		}
		const b = await Promise.race([
			nav.getBattery(),
			new Promise<null>((r) => window.setTimeout(() => r(null), 1500)),
		]);
		if (!b || !Number.isFinite(b.level)) {
			return {
				supported: false,
				charging: false,
				levelPct: 0,
				isAcOnly: false,
			};
		}
		const isAcOnly = b.level === 1 && b.charging && b.chargingTime === 0;
		return {
			supported: true,
			charging: Boolean(b.charging),
			levelPct: Math.round(b.level * 100),
			isAcOnly,
		};
	} catch {
		return { supported: false, charging: false, levelPct: 0, isAcOnly: false };
	}
}

function detectClockFormat(): string {
	try {
		const hc = Intl.DateTimeFormat().resolvedOptions().hourCycle;
		if (hc === "h11" || hc === "h12") return "12 小时制";
		if (hc === "h23" || hc === "h24") return "24 小时制";
		const sample = new Intl.DateTimeFormat(undefined, {
			hour: "numeric",
		}).format(new Date(2026, 0, 1, 22, 0));
		return /22/.test(sample) ? "24 小时制" : "12 小时制";
	} catch {
		return "24 小时制";
	}
}

function getTimeZoneDisplayName(timezone: string): string {
	try {
		const parts = new Intl.DateTimeFormat("zh-CN", {
			timeZone: timezone,
			timeZoneName: "long",
		}).formatToParts(new Date());
		const name = parts.find((p) => p.type === "timeZoneName")?.value;
		if (name && !/^GMT/.test(name)) return name;
	} catch {
		// ignore
	}
	return timezone;
}

function getLanguageRegionLabel(lang: string): {
	langName: string;
	regionName: string;
	regionCode: string;
} {
	const lower = lang.toLowerCase();
	if (lower === "zh-cn" || lower === "zh-hans" || lower === "zh-hans-cn") {
		return { langName: "中文（中国）", regionName: "中国", regionCode: "CN" };
	}
	if (lower === "zh-hk" || lower === "zh-hant-hk") {
		return {
			langName: "中文（中国香港）",
			regionName: "中国香港",
			regionCode: "HK",
		};
	}
	if (lower === "zh-mo" || lower === "zh-hant-mo") {
		return {
			langName: "中文（中国澳门）",
			regionName: "中国澳门",
			regionCode: "MO",
		};
	}
	if (lower === "zh-tw" || lower === "zh-hant-tw" || lower === "zh-hant") {
		return {
			langName: "中文（中国台湾）",
			regionName: "中国台湾",
			regionCode: "CN",
		};
	}
	if (lower.startsWith("zh")) {
		return { langName: "中文", regionName: "中文区", regionCode: "CN" };
	}
	if (lower.startsWith("ja"))
		return { langName: "日语", regionName: "日本", regionCode: "JP" };
	if (lower.startsWith("ko"))
		return { langName: "韩语", regionName: "韩国", regionCode: "KR" };
	if (lower === "en-us")
		return { langName: "英语（美国）", regionName: "美国", regionCode: "US" };
	if (lower === "en-gb")
		return { langName: "英语（英国）", regionName: "英国", regionCode: "GB" };
	if (lower.startsWith("en"))
		return { langName: "英语", regionName: "英语区", regionCode: "" };
	return { langName: lang, regionName: lang, regionCode: "" };
}

function getLocalTimePhrase(): string {
	const h = new Date().getHours();
	if (h < 5) return `凌晨 ${h === 0 ? 12 : h} 点左右`;
	if (h < 9) return `早上 ${h} 点左右`;
	if (h < 12) return `上午 ${h} 点左右`;
	if (h < 14) return `中午 ${h} 点左右`;
	if (h < 18) return `下午 ${h - 12} 点左右`;
	if (h < 23) return `晚上 ${h - 12} 点左右`;
	return "深夜 11 点左右";
}

function classifyHardwareTier(params: {
	gpuClean: string;
	cores: number;
	physWidth: number;
	physHeight: number;
}): {
	isHighEnd: boolean;
	screenTier: string;
	tierSummary: string;
} {
	const { gpuClean, cores, physWidth, physHeight } = params;
	const maxDim = Math.max(physWidth, physHeight);
	const screenTier =
		maxDim >= 3600
			? "4K"
			: maxDim >= 2400
				? "2K"
				: maxDim >= 1900
					? "1080P"
					: `${physWidth}×${physHeight}`;

	const highGpu =
		/RTX\s*(30|40|50)|RX\s*(6[789]|7[789]|90)|Apple M[1-9]|Radeon Pro|Quadro|Arc A7/i.test(
			gpuClean,
		);
	const isHighEnd = highGpu || cores >= 16 || maxDim >= 2560;
	const tierSummary = highGpu
		? "是台能写代码、剪视频、跑大模型的高配机器"
		: isHighEnd
			? "是台配置相当扎实、写代码和多任务都很从容的主力机"
			: "是台偏向轻量日常、浏览网页与办公都很顺手的设备";

	return { isHighEnd, screenTier, tierSummary };
}

function buildFurinaPortrait(params: {
	net: NetworkProbeResult;
	timezone: string;
	tzDisplayName: string;
	clockFormat: string;
	languages: readonly string[];
	os: string;
	browser: string;
	deviceType: string;
	gpuClean: string;
	physWidth: number;
	physHeight: number;
	refreshHz: number;
	cores: number;
	isExtendedScreen: boolean;
	battery: BatteryProbeResult;
	fonts: ReturnType<typeof probeFonts>;
	colorScheme: string;
	reducedMotion: string;
	adBlocked: boolean;
	canvasRandomized: boolean;
	gpc: boolean;
	dnt: boolean;
	webrtc: WebRtcResult;
	contradictions: ContradictionItem[];
	fingerprint: string;
}): PortraitParagraph[] {
	const {
		net,
		timezone,
		tzDisplayName,
		clockFormat,
		languages,
		os,
		browser,
		deviceType,
		gpuClean,
		physWidth,
		physHeight,
		refreshHz,
		cores,
		isExtendedScreen,
		battery,
		fonts,
		colorScheme,
		reducedMotion,
		adBlocked,
		canvasRandomized,
		gpc,
		dnt,
		webrtc,
		contradictions,
		fingerprint,
	} = params;

	const countryZh = getCountryDisplay(net.countryCode, net.countryName);
	const placeText = net.city
		? `${net.city}，${countryZh}`
		: countryZh || "未知地区";
	const primaryLang = languages[0] || navigator.language || "zh-CN";
	const { langName, regionName, regionCode } =
		getLanguageRegionLabel(primaryLang);
	const tzCountryCodes = TZ_COUNTRY_HINTS[timezone] || [];
	const tzRegionZh = tzCountryCodes[0]
		? getCountryDisplay(tzCountryCodes[0])
		: timezone;

	const isLaptop =
		deviceType === "桌面设备" &&
		(/laptop|mobile|max-q/i.test(gpuClean) ||
			(battery.supported && battery.levelPct < 100));
	const deviceLabel = isLaptop
		? `${os} 笔记本`
		: deviceType === "桌面设备"
			? `${os} 电脑`
			: `${os} ${deviceType}`;

	const { isHighEnd, screenTier, tierSummary } = classifyHardwareTier({
		gpuClean,
		cores,
		physWidth,
		physHeight,
	});

	const paragraphs: PortraitParagraph[] = [];

	// 第 1 段：语言、出口地、时区、时间制（略显宠溺的揪马脚语气）
	const p1: PortraitSegment[] = [
		{ text: "哼哼，抓到你啦——" },
		{ text: "你的语言设置指向", highlight: true },
		{
			text: regionName,
			highlight: true,
			flagCode: normalizeFlagCode(regionCode),
		},
		{ text: "，可芙芙这边看到的网络出口却在" },
		{
			text: placeText,
			highlight: true,
			sensitive: true,
			flagCode: normalizeFlagCode(net.countryCode),
		},
		{ text: "哦。平时说着" },
		{ text: langName, highlight: true },
		{ text: "，电脑的时区停在" },
		{ text: tzDisplayName, highlight: true },
		{ text: "，时钟用着" },
		{ text: clockFormat, highlight: true },
		{ text: "。" },
	];
	paragraphs.push({ segments: p1 });

	// 第 2 段：最关键的破绽（原版同款整句荧光笔，略带宠溺地轻轻揪出来）
	const warns = contradictions.filter((c) => c.severity === "warn");
	if (warns.length > 0) {
		const top = warns[0];
		paragraphs.push({
			segments: [
				{
					text: `最藏不住的一条被芙芙一眼揪出来啦：${top.title}——${top.detail}`,
					highlight: true,
				},
			],
		});
	}

	// 第 3 段：硬件配置与档次判断
	const p3: PortraitSegment[] = [
		{ text: "眼前陪着你的是一台" },
		{ text: deviceLabel, highlight: true },
		{ text: "，打开着" },
		{ text: browser, highlight: true },
		{ text: "，屏幕规格" },
		{ text: `${physWidth}×${physHeight} · ${refreshHz} Hz`, highlight: true },
		{ text: "，显卡是" },
		{ text: gpuClean, highlight: true },
		{ text: "：" },
		{ text: tierSummary, highlight: true },
		{ text: "，看来你平时对自己的家伙什还挺讲究的嘛。" },
	];
	paragraphs.push({ segments: p3 });

	// 第 4 段：运营商 / ASN、网络性质与代理推断（连贯整句高亮）
	const ispLower = `${net.isp} ${net.asn}`.toLowerCase();
	const isDatacenter =
		net.cfWarp === "on" ||
		net.cfWarp === "plus" ||
		DATACENTER_KEYWORDS.some((kw) => ispLower.includes(kw));
	const p4: PortraitSegment[] = [];
	if (net.isp || net.asn) {
		p4.push({ text: "你正经由" });
		const asnNum = net.asn.replace(/^AS/i, "");
		p4.push({
			text: net.isp || net.asn,
			highlight: true,
			sensitive: true,
			href: asnNum ? `https://asn.1ms.dog/zh-cn/AS${asnNum}` : undefined,
		});
		p4.push({ text: "连过来，" });
		p4.push({
			text: isDatacenter
				? "走的是机房或云代理网络"
				: "走的是普通网络（家庭、办公或手机都有可能，芙芙也分不太清呢）",
			highlight: true,
		});
		p4.push({ text: "；不过嘛，" });
	} else {
		p4.push({ text: "你的网络出口把运营商藏得严严实实的；不过嘛，" });
	}

	if (warns.length > 0) {
		const webrtcNote =
			webrtc.publicIps.length > 0 ? "、WebRTC 还顺手漏了公网候选地址" : "";
		p4.push({
			text: `IP 说你在${countryZh}，可时区指向${tzRegionZh}、浏览器语言指向${regionName}${webrtcNote}，这点小伪装在芙芙眼里一眼就穿帮啦，肯定偷偷挂着代理对不对`,
			highlight: true,
			sensitive: true,
		});
		p4.push({ text: "？" });
	} else {
		p4.push({
			text: "出口地区、系统时区和浏览器语言都乖乖对得上，一点都没跟芙芙藏着掖着呢",
			highlight: true,
		});
		p4.push({ text: "。" });
	}
	paragraphs.push({ segments: p4 });

	// 第 5 段：外观偏好、拦截器、防指纹与字体线索
	const hasAntiFp = canvasRandomized || gpc || dnt;
	const p5: PortraitSegment[] = [
		{ text: "你偏爱" },
		{ text: `${colorScheme}模式`, highlight: true },
		{ text: "，" },
		{
			text: adBlocked ? "乖乖装了广告拦截插件" : "没装广告拦截插件",
			highlight: true,
		},
		{ text: "，" },
		{
			text: hasAntiFp
				? canvasRandomized
					? "还给自己开了 Canvas 防指纹加噪的小盾牌"
					: "并在请求里附带了隐私保护信号（GPC/DNT）"
				: "也没给自己套什么防指纹的小盾牌",
			highlight: true,
		},
		{ text: "。" },
		{
			text: navigator.cookieEnabled
				? "Cookie 和本地存储都大大方方敞着，下次再来芙芙一样能一眼认出你"
				: "不过你禁用了 Cookie，倒是机灵地挡掉了一部分常规追踪",
			highlight: true,
		},
		{ text: "。偷偷装的字体也漏了点口风：" },
	];
	if (fonts.jobHint.kind === "dev") {
		p5.push({
			text: `你可能写代码（${fonts.jobHint.matched.slice(0, 2).join("、")}）`,
			highlight: true,
		});
	} else if (fonts.jobHint.kind === "design") {
		p5.push({
			text: `你可能做设计（${fonts.jobHint.matched.slice(0, 2).join("、")}）`,
			highlight: true,
		});
	} else if (fonts.jobHint.kind === "office") {
		p5.push({
			text: `你在用 Microsoft Office（${fonts.jobHint.matched.slice(0, 2).join("、")}）`,
			highlight: true,
		});
	} else {
		p5.push({ text: "看不出什么", highlight: true });
	}
	p5.push({ text: "。至于年龄嘛，这点小秘密芙芙从这些参数里可看不出来哦。" });
	paragraphs.push({ segments: p5 });

	// 第 6 段：设备规格总结、多屏、打开时间、电源状态
	const specParts = [
		screenTier,
		gpuClean !== "未知显卡" ? gpuClean : "",
		cores > 0 ? `${cores} 线程` : "",
	].filter(Boolean);
	const p6: PortraitSegment[] = [
		{ text: "在芙芙眼里，这是" },
		{
			text: `一台${isHighEnd ? "高配" : "常规"}机器（${specParts.join("、")}），${isExtendedScreen ? "还接了不止一块屏幕" : "目前接了单块屏幕"}`,
			highlight: true,
		},
		{ text: "。你在" },
		{ text: `当地时间${getLocalTimePhrase()}`, highlight: true },
		{ text: "悄悄溜进这个页面，" },
	];
	if (battery.supported) {
		p6.push({
			text: battery.isAcOnly
				? "插着电源"
				: battery.charging
					? `插着电源（${battery.levelPct}%）`
					: `正用电池（${battery.levelPct}%）`,
			highlight: true,
		});
		p6.push({ text: "，" });
	}
	p6.push({
		text:
			reducedMotion === "已开启"
				? "特意开启了减弱动态效果偏好"
				: "浏览器设置也乖乖没怎么动过",
		highlight: true,
	});
	p6.push({ text: "。" });
	paragraphs.push({ segments: p6 });

	// 第 7 段：指纹收尾
	paragraphs.push({
		segments: [
			{ text: "放在人海里，" },
			{
				text: `就算不问你要任何权限，芙芙也能凭专属短指纹 #${fingerprint} 把你轻轻认出来，最让你藏不住的是 WebGL、显卡、分辨率和字体`,
				highlight: true,
			},
			{ text: "——好啦好啦，不逗你了，下次记得藏仔细点呀。" },
		],
	});

	return paragraphs;
}

export function getCachedWhoReport(): WhoAreYouReport | null {
	if (getPreviewAgentToken()) return null;
	if (memoryReport) return memoryReport;
	if (typeof window === "undefined") return null;
	try {
		const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as WhoAreYouReport;
		if (parsed?.summary && Array.isArray(parsed.items)) {
			memoryReport = parsed;
			return parsed;
		}
	} catch {
		// ignore storage errors
	}
	return null;
}

export async function runWhoAreYouScan(
	force = false,
): Promise<WhoAreYouReport> {
	const isPreview = Boolean(getPreviewAgentToken());
	if (!force && !isPreview) {
		const cached = getCachedWhoReport();
		if (cached) return cached;
		if (inflightPromise) return inflightPromise;
	}

	const task = (async (): Promise<WhoAreYouReport> => {
		const startedAt = performance.now();
		const ua = navigator.userAgent || "";
		const languages = navigator.languages?.length
			? navigator.languages
			: [navigator.language || "unknown"];
		const timezone =
			Intl.DateTimeFormat().resolvedOptions().timeZone || "未知时区";
		const tzOffsetMin = -new Date().getTimezoneOffset();
		const tzOffsetStr = `UTC${tzOffsetMin >= 0 ? "+" : ""}${(tzOffsetMin / 60).toFixed(tzOffsetMin % 60 === 0 ? 0 : 1)}`;

		const jsEngine = detectJsEngine();
		const webgl = probeWebGl();

		const [
			hiOs,
			net,
			webrtc,
			canvasRes,
			audioHash,
			refreshHz,
			battery,
			adBlock,
		] = await Promise.all([
			probeHighEntropyOs(),
			probeNetwork(),
			probeWebRtc(),
			probeCanvas(),
			probeAudio(),
			estimateRefreshRate(),
			probeBattery(),
			probeAdBlocker(),
		]);

		const { os, browser, deviceType } = parseBrowserAndOs(ua, hiOs);
		const fonts = probeFonts(os);
		const behaviorSnap = getAgentBehaviorSnapshot();
		const aiAgent = detectAiAgent(ua, hiOs.brands || []);

		const webglHash = await sha256Short(webgl.hashInput, 10);
		const fontHash = await sha256Short(fonts.detected.join(","), 10);
		const combinedSeed = [
			os,
			jsEngine.engine,
			webgl.rendererRaw,
			`${screen.width}x${screen.height}@${window.devicePixelRatio}`,
			timezone,
			navigator.hardwareConcurrency || "",
			canvasRes.randomized ? "noisy" : canvasRes.hash,
			audioHash,
			fontHash,
		].join("|");
		const combinedFpHex = await sha256Hex(combinedSeed);
		const combinedFingerprint = `${combinedFpHex.slice(0, 8)}·${combinedFpHex.slice(8, 16)}`;

		const colorScheme = window.matchMedia("(prefers-color-scheme: dark)")
			.matches
			? "深色"
			: "浅色";
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
			.matches
			? "已开启"
			: "默认";
		const gamut = window.matchMedia("(color-gamut: rec2020)").matches
			? "Rec.2020"
			: window.matchMedia("(color-gamut: p3)").matches
				? "Display P3"
				: "sRGB";
		const hdr = window.matchMedia("(dynamic-range: high)").matches
			? "支持 HDR"
			: "SDR";

		const conn = (
			navigator as Navigator & {
				connection?: {
					effectiveType?: string;
					downlink?: number;
					rtt?: number;
					saveData?: boolean;
				};
				deviceMemory?: number;
				globalPrivacyControl?: boolean;
				gpu?: unknown;
			}
		).connection;
		const deviceMemory = (navigator as Navigator & { deviceMemory?: number })
			.deviceMemory;
		const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean })
			.globalPrivacyControl;
		const hasWebGpu = "gpu" in navigator;

		const dpr = window.devicePixelRatio || 1;
		const [physWidth, physHeight] = resolvePhysicalScreen(
			screen.width,
			screen.height,
			dpr,
		);
		const isExtendedScreen = Boolean(
			(screen as Screen & { isExtended?: boolean }).isExtended,
		);
		const clockFormat = detectClockFormat();
		const tzDisplayName = getTimeZoneDisplayName(timezone);
		const cores = navigator.hardwareConcurrency || 0;

		const screenText = `${physWidth}×${physHeight} · ${refreshHz}Hz (@${dpr}x)`;
		const countryZh = getCountryDisplay(net.countryCode, net.countryName);
		const safeRegion =
			net.countryCode === "TW" && /^(taiwan|台湾)/i.test(net.region.trim())
				? ""
				: net.region;
		const locationText =
			[countryZh, safeRegion, net.city].filter(Boolean).join(" · ") ||
			"未知位置";
		const coordinatesText = formatCoordinates(net.latitude, net.longitude);

		const visitWhere = net.city
			? `${net.city}，${countryZh}`
			: countryZh || "未知地点";
		const fingerprintCard = buildFingerprintVisitCard({
			fpHex: combinedFpHex,
			randomized: canvasRes.randomized,
			where: visitWhere,
			parts: {
				canvas: canvasRes.randomized ? "noisy" : canvasRes.hash,
				webgl: webglHash,
				audio: audioHash,
				fonts: fontHash,
				screen: `${physWidth}x${physHeight}`,
				timezone,
				language: languages.join(","),
			},
			persist: !isPreview,
		});

		const contradictions = buildContradictions({
			net,
			timezone,
			languages,
			ua,
			os,
			browser,
			engine: jsEngine.engine,
			webglVendor: webgl.vendor,
			webglRendererRaw: webgl.rendererRaw,
			canvasRandomized: canvasRes.randomized,
			canvasPixelNoised: canvasRes.pixelNoised,
			webrtc,
			adBlock,
			aiAgent,
		});

		const warnCount = contradictions.filter(
			(c) => c.severity === "warn",
		).length;

		const portraitParagraphs = buildFurinaPortrait({
			net,
			timezone,
			tzDisplayName,
			clockFormat,
			languages,
			os,
			browser,
			deviceType,
			gpuClean: webgl.rendererClean,
			physWidth,
			physHeight,
			refreshHz,
			cores,
			isExtendedScreen,
			battery,
			fonts,
			colorScheme,
			reducedMotion,
			adBlocked: adBlock.blocked,
			canvasRandomized: canvasRes.randomized,
			gpc: Boolean(gpc),
			dnt: navigator.doNotTrack === "1",
			webrtc,
			contradictions,
			fingerprint: combinedFingerprint,
		});
		const portrait = portraitParagraphs.flatMap((p) => p.segments);

		const items: SnifferItem[] = [
			// 网络与出口
			{
				id: "ip",
				category: "network",
				label: "公网出口 IP",
				value: net.ip,
				detail: `探测来源：${net.source}`,
				sensitive: true,
			},
			{
				id: "isp",
				category: "network",
				label: "运营商 / ASN",
				value: [net.asn, net.isp].filter(Boolean).join(" · ") || "未识别",
				sensitive: true,
			},
			{
				id: "cf-edge",
				category: "network",
				label: "Cloudflare 边缘与协议",
				value:
					[net.cfColo && `节点 ${net.cfColo}`, net.cfHttp, net.cfTls]
						.filter(Boolean)
						.join(" / ") || "未探测到",
				detail: net.cfWarp ? `WARP 状态：${net.cfWarp}` : undefined,
			},
			{
				id: "webrtc",
				category: "network",
				label: "WebRTC 候选探测",
				value: webrtc.status,
				sensitive: webrtc.publicIps.length > 0 || webrtc.localIps.length > 0,
			},
			{
				id: "connection",
				category: "network",
				label: "网络质量 API",
				value: conn
					? `${conn.effectiveType || "未知"} · 下行约 ${conn.downlink ?? "?"} Mbps · RTT ${conn.rtt ?? "?"}ms`
					: "浏览器未公开此接口",
			},

			// 地理位置与时间
			{
				id: "geo",
				category: "location",
				label: "IP 归属地",
				value: locationText,
				sensitive: true,
			},
			{
				id: "coords",
				category: "location",
				label: "IP 出口经纬度",
				value: coordinatesText || "未获取",
				sensitive: true,
			},
			{
				id: "timezone",
				category: "location",
				label: "系统时区",
				value: `${timezone} (${tzOffsetStr})`,
			},
			{
				id: "languages",
				category: "location",
				label: "浏览器语言偏好",
				value: languages.join(", "),
			},

			// 设备与硬件
			{
				id: "os-device",
				category: "device",
				label: "系统与设备形态",
				value: `${os} · ${deviceType}`,
				detail: `平台标识：${navigator.platform || "未知"}`,
			},
			{
				id: "cpu-mem",
				category: "device",
				label: "处理器与内存",
				value: `${navigator.hardwareConcurrency || "?"} 逻辑核心 · ${deviceMemory ? `${deviceMemory} GB 内存` : "内存已隐藏"}`,
			},
			{
				id: "screen",
				category: "device",
				label: "屏幕与刷新率",
				value: screenText,
				detail: `色深 ${screen.colorDepth}-bit · 色域 ${gamut} · ${hdr}`,
			},
			{
				id: "touch",
				category: "device",
				label: "输入与触控",
				value:
					navigator.maxTouchPoints > 0
						? `支持触控（${navigator.maxTouchPoints} 点）`
						: "精细指针（鼠标/触控板）",
			},

			// 浏览器与引擎
			{
				id: "browser",
				category: "browser",
				label: "浏览器版本",
				value: browser,
				detail: ua.slice(0, 110),
			},
			{
				id: "js-engine",
				category: "browser",
				label: "真实 JS 引擎",
				value: jsEngine.engine,
				detail: jsEngine.evidence,
			},
			{
				id: "automation",
				category: "browser",
				label: "AI Agent / 小爬虫捕获",
				value: aiAgent.detected
					? `已当场捕获：${aiAgent.name}（${aiAgent.matchedToken}）`
					: "未检出（正常人类访客）",
				detail:
					aiAgent.signals.length > 0 ? aiAgent.signals.join(" · ") : undefined,
			},
			{
				id: "behavior",
				category: "browser",
				label: "指针与交互行为",
				value: behaviorSnap.label,
				detail: behaviorSnap.detail,
			},

			// 图形与指纹
			{
				id: "gpu",
				category: "fingerprint",
				label: "显卡渲染器 (WebGL)",
				value: webgl.rendererClean,
				detail:
					webgl.rendererRaw !== webgl.rendererClean
						? webgl.rendererRaw
						: undefined,
			},
			{
				id: "combined-fp",
				category: "fingerprint",
				label: "综合设备短指纹",
				value: `#${combinedFingerprint}`,
				detail: "基于硬件、引擎、渲染与字体特征聚合",
			},
			{
				id: "canvas-fp",
				category: "fingerprint",
				label: "Canvas 2D 指纹",
				value: canvasRes.randomized
					? `#${canvasRes.hash}（已加噪随机化）`
					: `#${canvasRes.hash}`,
			},
			{
				id: "webgl-fp",
				category: "fingerprint",
				label: "WebGL 参数指纹",
				value: `#${webglHash}`,
				detail: hasWebGpu ? "支持 WebGPU" : "未启用 WebGPU",
			},
			{
				id: "audio-fp",
				category: "fingerprint",
				label: "AudioContext 音频指纹",
				value:
					audioHash === "不支持" || audioHash === "受限"
						? audioHash
						: `#${audioHash}`,
			},

			// 字体画像
			{
				id: "fonts-summary",
				category: "fonts",
				label: "本机字体特征",
				value: fonts.summary,
				detail:
					fonts.detected.length > 0
						? fonts.detected.join("、")
						: "未暴露额外字体",
			},
			{
				id: "fonts-dev",
				category: "fonts",
				label: "开发者字体线索",
				value:
					fonts.devFonts.length > 0
						? fonts.devFonts.join("、")
						: "未检出常见编程字体",
			},

			// 偏好与保护
			{
				id: "theme-pref",
				category: "preferences",
				label: "系统外观与动效偏好",
				value: `${colorScheme}模式 · 减弱动效：${reducedMotion}`,
			},
			{
				id: "privacy-signals",
				category: "preferences",
				label: "隐私信号 (GPC / DNT)",
				value: `GPC: ${gpc ? "开启" : "未开启"} · DNT: ${navigator.doNotTrack === "1" ? "开启" : "未开启"}`,
			},
			{
				id: "adblock-item",
				category: "preferences",
				label: "广告拦截状态",
				value: adBlock.blocked
					? adBlock.method === "dom"
						? "已拦截（诱饵广告元素被隐藏）"
						: "已拦截（广告脚本网络请求被阻断）"
					: "未检测到",
			},
			{
				id: "storage",
				category: "preferences",
				label: "本地存储能力",
				value: `Cookie ${navigator.cookieEnabled ? "可用" : "禁用"} · IndexedDB ${"indexedDB" in window ? "可用" : "不可用"}`,
			},
		];

		const report: WhoAreYouReport = {
			timestamp: Date.now(),
			durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
			summary: {
				ip: net.ip,
				location: locationText,
				coordinates: coordinatesText,
				isp: net.isp || "未知运营商",
				countryCode: net.countryCode,
				timezone,
				language: languages[0] || "未知",
				os,
				browser,
				engine: jsEngine.engine,
				gpu: webgl.rendererClean,
				screen: screenText,
				fingerprint: combinedFingerprint,
				contradictionCount: warnCount,
				totalSniffers: items.length,
			},
			aiAgent,
			fingerprintCard,
			portrait,
			portraitParagraphs,
			contradictions,
			items,
		};

		// 预览模式不污染缓存；只有成功拿到出口 IP 与地区时才写入会话缓存
		if (!isPreview && net.ip !== "未获取" && net.countryCode) {
			memoryReport = report;
			try {
				window.sessionStorage.setItem(
					SESSION_CACHE_KEY,
					JSON.stringify(report),
				);
			} catch {
				// ignore quota errors
			}
		}
		return report;
	})();

	inflightPromise = task;
	try {
		return await task;
	} finally {
		if (inflightPromise === task) {
			inflightPromise = null;
		}
	}
}
