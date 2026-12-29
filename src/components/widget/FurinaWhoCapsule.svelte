<script lang="ts">
import { onMount, tick } from "svelte";
import {
	applyBehaviorToReport,
	forgetFingerprintHistory,
	getCachedWhoReport,
	runWhoAreYouScan,
	startAgentBehaviorMonitor,
	type SnifferItem,
	type WhoAreYouReport,
} from "@/utils/who-are-you";

type ScanStatus = "scanning" | "ready";

let status = $state<ScanStatus>("scanning");
let report = $state<WhoAreYouReport | null>(null);
let modalOpen = $state(false);
let modalVisible = $state(false);
let modalClosing = $state(false);
let modalEl = $state<HTMLDivElement | null>(null);
let blurSensitive = $state(false);
let detailsExpanded = $state(false);
let rescanning = $state(false);
let copiedFp = $state(false);
let agentBubbleDismissed = $state(false);
let forgotVisit = $state(false);
let stabilityExpanded = $state(false);

const aiAgentCaught = $derived(Boolean(report?.aiAgent?.detected));

const CATEGORY_LABELS: Record<SnifferItem["category"], string> = {
	network: "网络与出口",
	location: "位置与时间",
	device: "设备与硬件",
	browser: "浏览器与引擎",
	fingerprint: "图形与指纹",
	fonts: "字体画像",
	preferences: "偏好与隐私保护",
};

const CATEGORY_ORDER: SnifferItem["category"][] = [
	"network",
	"location",
	"device",
	"browser",
	"fingerprint",
	"fonts",
	"preferences",
];

function safeFlagCode(code?: string): string | null {
	if (!code) return null;
	const lower = code.trim().toLowerCase();
	if (!/^[a-z]{2}$/.test(lower)) return null;
	// 渲染层二次兜底：绝不请求 tw.png
	return lower === "tw" ? "cn" : lower;
}

function portal(node: HTMLElement) {
	document.body.appendChild(node);
	return {
		destroy() {
			node.remove();
		},
	};
}

async function performScan(force = false) {
	if (force) {
		rescanning = true;
		status = "scanning";
	}
	const minDelay = force ? 750 : 950;
	const start = performance.now();
	try {
		const res = await runWhoAreYouScan(force);
		const elapsed = performance.now() - start;
		if (elapsed < minDelay) {
			await new Promise((r) => window.setTimeout(r, minDelay - elapsed));
		}
		report = res;
		forgotVisit = false;
		status = "ready";
	} finally {
		rescanning = false;
	}
}

onMount(() => {
	// 启动实时指针轨迹与点击来源监听（与原版 FP-Agent 行为检测一致）
	const stopMonitor = startAgentBehaviorMonitor((snap) => {
		if (!report) return;
		const wasCaught = report.aiAgent?.detected;
		report = applyBehaviorToReport(report, snap);
		if (!wasCaught && report.aiAgent?.detected) {
			agentBubbleDismissed = false;
		}
	});

	const cached = getCachedWhoReport();
	if (cached) {
		report = cached;
		status = "ready";
		return stopMonitor;
	}
	// 错开首屏最拥堵的资源下载高峰，让芙芙从容观察，提高首次检测准确率
	if (document.readyState === "complete") {
		void performScan(false);
		return stopMonitor;
	}
	let started = false;
	const start = () => {
		if (started) return;
		started = true;
		void performScan(false);
	};
	window.addEventListener("load", start, { once: true });
	const fallbackTimer = window.setTimeout(start, 800);
	return () => {
		stopMonitor();
		window.removeEventListener("load", start);
		window.clearTimeout(fallbackTimer);
	};
});

$effect(() => {
	if (!modalOpen) return;
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			void dismissModal();
		}
	};
	const prevOverflow = document.documentElement.style.overflow;
	document.documentElement.style.overflow = "hidden";
	window.addEventListener("keydown", onKeyDown);
	return () => {
		document.documentElement.style.overflow = prevOverflow;
		window.removeEventListener("keydown", onKeyDown);
	};
});

function handleCapsuleClick() {
	if (status !== "ready" || !report) return;
	if (modalOpen && !modalClosing) return;
	modalClosing = false;
	modalVisible = false;
	modalOpen = true;
	window.requestAnimationFrame(() => {
		window.requestAnimationFrame(() => {
			if (modalOpen && !modalClosing) {
				modalVisible = true;
			}
		});
	});
}

async function dismissModal() {
	if (!modalOpen || modalClosing) return;
	modalClosing = true;
	await tick();

	const finish = () => {
		modalOpen = false;
		modalVisible = false;
		modalClosing = false;
	};

	const fade = modalEl
		?.getAnimations?.()
		.find(
			(animation) =>
				"transitionProperty" in animation &&
				animation.transitionProperty === "opacity",
		);
	if (fade) {
		void fade.finished.then(finish, finish);
	} else {
		finish();
	}
}

async function copyFingerprint() {
	if (!report) return;
	try {
		const id =
			report.fingerprintCard?.idFormatted || report.summary.fingerprint;
		await navigator.clipboard.writeText(id);
		copiedFp = true;
		window.setTimeout(() => {
			copiedFp = false;
		}, 1600);
	} catch {
		// ignore
	}
}

function handleForgetVisit() {
	forgetFingerprintHistory();
	forgotVisit = true;
	stabilityExpanded = false;
}

const groupedItems = $derived.by(() => {
	if (!report) return [];
	return CATEGORY_ORDER.map((cat) => ({
		category: cat,
		label: CATEGORY_LABELS[cat],
		items: report!.items.filter((i) => i.category === cat),
	})).filter((g) => g.items.length > 0);
});
</script>

<div class="furina-who-host">
	{#if status === "ready" && report?.aiAgent?.detected && !agentBubbleDismissed}
		<div
			class="furina-agent-bubble"
			role="status"
			aria-live="polite"
			data-furina-agent-caught={report.aiAgent.matchedToken}
		>
			<div class="furina-agent-bubble-head">
				<span class="furina-agent-tag">
					抓到 AI 小爬虫 · {report.aiAgent.name}
				</span>
				<button
					type="button"
					class="furina-agent-bubble-close"
					aria-label="收起彩蛋提示"
					onclick={() => (agentBubbleDismissed = true)}
				>
					✕
				</button>
			</div>
			<p class="furina-agent-bubble-text">{report.aiAgent.bubbleMessage}</p>
		</div>
	{/if}

	<button
		type="button"
		class="furina-capsule"
		class:is-scanning={status === "scanning"}
		class:is-ready={status === "ready"}
		class:is-agent={aiAgentCaught}
		aria-busy={status === "scanning"}
		aria-label={status === "ready"
			? aiAgentCaught
				? `抓到一只 AI 小爬虫：${report?.aiAgent?.name}！点击查看芙芙彩蛋`
				: "芙芙找到你啦！点击查看芙芙眼中的你"
			: "芙芙正在看你"}
		onclick={handleCapsuleClick}
	>
		<!-- 外部水韵流光晕 -->
		<span class="furina-glow" aria-hidden="true"></span>
		<!-- 旋转流光边框层 -->
		<span class="furina-ring" aria-hidden="true"></span>

		<!-- 胶囊本体 -->
		<span class="furina-surface">
			<!-- 内部水韵波纹与扫光 -->
			<span class="furina-caustics" aria-hidden="true"></span>
			<span class="furina-shimmer" aria-hidden="true"></span>

			<span class="furina-content">
				<span class="furina-badge-icon" aria-hidden="true">
					{#if status === "scanning"}
						<svg class="furina-spin" viewBox="0 0 24 24" fill="none">
							<path
								d="M12 2.5C12 2.5 6.5 9 6.5 13.5C6.5 16.5376 8.96243 19 12 19C15.0376 19 17.5 16.5376 17.5 13.5C17.5 9 12 2.5 12 2.5Z"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
							<circle cx="12" cy="13.5" r="2" fill="currentColor" opacity="0.65" />
						</svg>
					{:else}
						<svg class="furina-sparkle" viewBox="0 0 24 24" fill="currentColor">
							<path
								d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z"
							/>
							<path
								d="M19 3L19.8 5.2L22 6L19.8 6.8L19 9L18.2 6.8L16 6L18.2 5.2L19 3Z"
								opacity="0.75"
							/>
						</svg>
					{/if}
				</span>

				<span class="furina-title">
					{#if status === "scanning"}
						芙芙正在看你......
					{:else if aiAgentCaught}
						抓到 AI 小爬虫啦！
					{:else}
						芙芙找到你啦！
					{/if}
				</span>

				<span class="furina-sub">
					{#if status === "scanning"}
						正在轻声感知你的足迹
					{:else if aiAgentCaught && report?.aiAgent}
						当场捕获 {report.aiAgent.name} · 点我领彩蛋
					{:else if report && report.summary.contradictionCount > 0}
						发现 {report.summary.contradictionCount} 处小破绽 · 点我查看
					{:else}
						点我看看芙芙眼中的你
					{/if}
				</span>
			</span>
		</span>
	</button>
</div>

{#if modalOpen && report}
	<div
		use:portal
		class="furina-modal-backdrop"
		data-open={modalVisible ? "" : undefined}
		data-closing={modalClosing ? "" : undefined}
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) void dismissModal();
		}}
	>
		<div
			bind:this={modalEl}
			class="furina-modal"
			data-open={modalVisible ? "" : undefined}
			data-closing={modalClosing ? "" : undefined}
			role="dialog"
			aria-modal="true"
			aria-labelledby="furina-who-modal-title"
		>
			<!-- 顶部装饰流光条 -->
			<div class="furina-modal-aurora" aria-hidden="true"></div>

			<header class="furina-modal-header">
				<div class="furina-modal-heading">
					<span class="furina-modal-pill">
						<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true">
							<path d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z" />
						</svg>
						{aiAgentCaught ? "芙芙の元素视野 · 捕获 AI 小爬虫" : "芙芙の元素视野"}
					</span>
					<div class="furina-modal-title-row">
						<h3 id="furina-who-modal-title">
							{aiAgentCaught && report.aiAgent
								? `抓到一只 ${report.aiAgent.name} 啦！`
								: "芙芙找到你啦！"}
						</h3>
						{#if report.summary.coordinates}
							<span
								class="furina-coords-badge furina-mono"
								class:furina-seg-blur={blurSensitive}
								title="IP 出口参考经纬度"
							>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13" aria-hidden="true">
									<path stroke-linecap="round" stroke-linejoin="round" d="M12 21s-6-5.686-6-10a6 6 0 1 1 12 0c0 4.314-6 10-6 10Z" />
									<circle cx="12" cy="11" r="2.2" />
								</svg>
								{report.summary.coordinates}
							</span>
						{/if}
					</div>
					<p class="furina-modal-meta">
						已完成 {report.summary.totalSniffers} 项前端嗅探 · 耗时 {report.durationMs}ms · 零权限弹窗
					</p>
				</div>

				<div class="furina-modal-actions">
					<button
						type="button"
						class="furina-icon-btn"
						class:is-active={blurSensitive}
						onclick={() => (blurSensitive = !blurSensitive)}
						title="模糊 IP 与位置信息，方便截图分享"
					>
						{blurSensitive ? "已打码" : "隐私打码"}
					</button>
					<button
						type="button"
						class="furina-icon-btn"
						disabled={rescanning}
						onclick={() => performScan(true)}
						title="重新运行所有嗅探器"
					>
						{rescanning ? "检测中..." : "重新检测"}
					</button>
					<button
						type="button"
						class="furina-close-btn"
						aria-label="关闭弹窗"
						onclick={() => void dismissModal()}
					>
						✕
					</button>
				</div>
			</header>

			<div class="furina-modal-body">
				{#if report.aiAgent?.detected}
					<section class="furina-section furina-agent-card">
						<div class="furina-agent-card-top">
							<span class="furina-agent-card-badge">当场捕获 · AI 小爬虫彩蛋</span>
							<span class="furina-agent-token furina-mono">{report.aiAgent.matchedToken}</span>
						</div>
						<p class="furina-agent-card-note">{report.aiAgent.easterEggNote}</p>
					</section>
				{/if}

				<!-- 芙芙画像段落 -->
				<section class="furina-section furina-portrait-card">
					<div class="furina-section-label">芙芙眼中的你</div>
					<div class="furina-portrait-body">
						{#each report.portraitParagraphs ?? [{ segments: report.portrait }] as para}
							<p
								class="furina-portrait-text"
								class:is-warn={para.emphasis === "warn"}
							>
								{#each para.segments as seg}
									{@const flag = safeFlagCode(seg.flagCode)}
									{#if seg.href}
										<a
											href={seg.href}
											target="_blank"
											rel="noopener noreferrer"
											class="furina-seg-link"
											class:furina-seg-highlight={seg.highlight}
											class:furina-seg-blur={blurSensitive && seg.sensitive}
										>{#if flag}<img
												class="furina-flag"
												src={`https://flagcdn.com/w40/${flag}.png`}
												alt=""
												loading="lazy"
												onerror={(e) => {
													(e.currentTarget as HTMLImageElement).style.display = "none";
												}}
											/>{/if}{seg.text}</a>
									{:else}
										<span
											class:furina-seg-highlight={seg.highlight}
											class:furina-seg-blur={blurSensitive && seg.sensitive}
										>{#if flag}<img
												class="furina-flag"
												src={`https://flagcdn.com/w40/${flag}.png`}
												alt=""
												loading="lazy"
												onerror={(e) => {
													(e.currentTarget as HTMLImageElement).style.display = "none";
												}}
											/>{/if}{seg.text}</span>
									{/if}
								{/each}
							</p>
						{/each}
					</div>
				</section>

				<!-- 浏览器指纹 ID 卡片（同心圆图腾 + 回访记忆 + 稳定性对比） -->
				{#if report.fingerprintCard}
					{@const fpCard = report.fingerprintCard}
					<section class="furina-section">
						<div class="furina-fp-card" class:is-rand={fpCard.randomized}>
							<button
								type="button"
								class="furina-fp-forget"
								title="忘掉上次来访记录"
								aria-label="忘掉上次来访记录"
								hidden={forgotVisit}
								onclick={handleForgetVisit}
							>
								✕
							</button>

							<div class="furina-fp-art-wrap" aria-hidden="true">
								{#if fpCard.randomized}
									<div class="furina-fp-rand-disc"></div>
								{:else}
									<svg class="furina-fp-art" viewBox="0 0 64 64">
										<circle cx="32" cy="32" r="2.3" />
										<path d={fpCard.svgPaths} />
									</svg>
								{/if}
							</div>

							<div class="furina-fp-body">
								<div class="furina-fp-label-row">
									<span class="furina-fp-label">浏览器指纹 ID</span>
									{#if !fpCard.randomized}
										<button
											type="button"
											class="furina-fp-copy-pill"
											onclick={copyFingerprint}
										>
											{copiedFp ? "已复制" : "复制"}
										</button>
									{/if}
								</div>

								<div class="furina-fp-id furina-mono">
									{fpCard.randomized
										? "每次都不一样（开了防指纹）"
										: fpCard.idFormatted}
								</div>

								<div class="furina-fp-note">{fpCard.note}</div>

								<div class="furina-fp-return">
									{#if forgotVisit}
										好啦，芙芙已经乖乖忘掉你上次来过的记录啦。
									{:else if fpCard.randomized}
										你的浏览器打乱了绘图指纹，下次再来芙芙就认不出这枚印记咯。
									{:else if fpCard.hasPrevious}
										你 {fpCard.previousAgo} 来过，当时你的 IP 在
										<span class:furina-seg-blur={blurSensitive}>
											{fpCard.previousWhere}
										</span>。
										{#if fpCard.sameAsPrevious}
											指纹没变：不用 Cookie 芙芙也认出了你。
										{:else if fpCard.changedLabels.length > 0}
											这次指纹换了模样（变化项：{fpCard.changedLabels.join("、")}）。
										{:else}
											这次指纹和上次有点不一样呢。
										{/if}
									{:else}
										这是芙芙第一次记住这枚指纹，下次再来试试看还能不能一眼认出你哦。
									{/if}
								</div>
							</div>
						</div>

						{#if !forgotVisit && fpCard.stabilityParts.length > 0}
							{@const sameCount = fpCard.stabilityParts.filter((p) => p.same).length}
							<div class="furina-stab-wrap">
								<button
									type="button"
									class="furina-stab-toggle"
									aria-expanded={stabilityExpanded}
									onclick={() => (stabilityExpanded = !stabilityExpanded)}
								>
									<span>
										指纹稳定性 · {sameCount}/{fpCard.stabilityParts.length} 项不变
									</span>
									<span class="furina-chevron" class:is-open={stabilityExpanded}>▾</span>
								</button>
								{#if stabilityExpanded}
									<div class="furina-stab-grid">
										{#each fpCard.stabilityParts as part (part.key)}
											<div class="furina-stab-chip" class:is-diff={!part.same}>
												<span>{part.label}</span>
												<strong>{part.same ? "=" : "≠"}</strong>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					</section>
				{/if}

				<!-- 关键信息速览 -->
				<section class="furina-quick-grid">
					<div class="furina-quick-card">
						<span class="furina-quick-label">出口与位置</span>
						<span
							class="furina-quick-value"
							class:furina-seg-blur={blurSensitive}
						>
							{report.summary.location}
						</span>
						<span
							class="furina-quick-sub"
							class:furina-seg-blur={blurSensitive}
						>
							{report.summary.ip}
						</span>
					</div>

					<div class="furina-quick-card">
						<span class="furina-quick-label">设备与浏览器</span>
						<span class="furina-quick-value">{report.summary.os}</span>
						<span class="furina-quick-sub">
							{report.summary.browser} · {report.summary.engine}
						</span>
					</div>

					<div class="furina-quick-card">
						<span class="furina-quick-label">图形与屏幕</span>
						<span class="furina-quick-value">{report.summary.gpu}</span>
						<span class="furina-quick-sub">{report.summary.screen}</span>
					</div>

					<div class="furina-quick-card">
						<span class="furina-quick-label">时区与语言</span>
						<span class="furina-quick-value">{report.summary.timezone}</span>
						<span class="furina-quick-sub">{report.summary.language}</span>
					</div>
				</section>

				<!-- 矛盾与特征检出 -->
				<section class="furina-section">
					<div class="furina-section-label">
						一致性与伪装检查
						{#if report.summary.contradictionCount > 0}
							<span class="furina-count-pill is-warn">
								{report.summary.contradictionCount} 项异常线索
							</span>
						{:else}
							<span class="furina-count-pill is-ok">特征自洽</span>
						{/if}
					</div>
					<div class="furina-check-list">
						{#each report.contradictions as item (item.id)}
							<div class="furina-check-item" data-severity={item.severity}>
								<span class="furina-check-dot" aria-hidden="true"></span>
								<div class="furina-check-content">
									<div class="furina-check-title">{item.title}</div>
									<div class="furina-check-detail">{item.detail}</div>
								</div>
							</div>
						{/each}
					</div>
				</section>

				<!-- 详细嗅探项（可折叠） -->
				<section class="furina-section">
					<button
						type="button"
						class="furina-expand-btn"
						aria-expanded={detailsExpanded}
						onclick={() => (detailsExpanded = !detailsExpanded)}
					>
						<span>
							{detailsExpanded
								? "收起你的元素档案"
								: `展开你的元素档案（共 ${report.items.length} 项）`}
						</span>
						<span class="furina-chevron" class:is-open={detailsExpanded}>▾</span>
					</button>

					{#if detailsExpanded}
						<div class="furina-details-wrap">
							{#each groupedItems as group (group.category)}
								<div class="furina-group">
									<div class="furina-group-title">{group.label}</div>
									<div class="furina-sniffer-list">
										{#each group.items as item (item.id)}
											<div class="furina-sniffer-row">
												<div class="furina-sniffer-label">{item.label}</div>
												<div class="furina-sniffer-val-wrap">
													<div
														class="furina-sniffer-value"
														class:furina-seg-blur={blurSensitive && item.sensitive}
													>
														{item.value}
													</div>
													{#if item.detail}
														<div
															class="furina-sniffer-detail"
															class:furina-seg-blur={blurSensitive && item.sensitive}
														>
															{item.detail}
														</div>
													{/if}
												</div>
											</div>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</section>
			</div>

			<footer class="furina-modal-footer">
				所有检测均在你的浏览器本地实时完成，本站不会记录或上传任何隐私数据 · 灵感致敬
				<a
					href="https://github.com/yt1988/who-are-you"
					target="_blank"
					rel="noopener noreferrer"
				>
					who-are-you
				</a>
			</footer>
		</div>
	</div>
{/if}

<style>
	@property --furina-angle {
		syntax: "<angle>";
		initial-value: 0deg;
		inherits: false;
	}

	.furina-who-host {
		position: fixed;
		left: 1.5rem;
		bottom: 1.5rem;
		z-index: 999;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: flex-start;
		gap: 0.6rem;
		pointer-events: none;
	}

	/* 捕获到 AI 小爬虫时在胶囊上方自动冒出的芙芙气泡（不点胶囊也能直接被 Agent 看到） */
	.furina-agent-bubble {
		position: relative;
		width: min(268px, calc(100vw - 2.5rem));
		padding: 0.7rem 0.85rem;
		border-radius: 1rem 1rem 1rem 0.25rem;
		background: rgba(255, 255, 255, 0.9);
		backdrop-filter: blur(18px) saturate(160%);
		-webkit-backdrop-filter: blur(18px) saturate(160%);
		border: 1px solid rgba(168, 85, 247, 0.42);
		box-shadow:
			0 12px 30px rgba(79, 70, 229, 0.18),
			0 0 0 1px rgba(255, 255, 255, 0.5) inset;
		color: #0f172a;
		pointer-events: auto;
	}

	:global(.dark) .furina-agent-bubble {
		background: rgba(15, 23, 42, 0.88);
		border-color: rgba(192, 132, 252, 0.42);
		color: #f1f5f9;
		box-shadow: 0 14px 34px rgba(2, 6, 23, 0.58);
	}

	.furina-agent-bubble-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.3rem;
	}

	.furina-agent-tag {
		font-size: 0.72rem;
		font-weight: 700;
		color: #7c3aed;
	}

	:global(.dark) .furina-agent-tag {
		color: #d8b4fe;
	}

	.furina-agent-bubble-close {
		border: 0;
		background: transparent;
		color: inherit;
		opacity: 0.55;
		font-size: 0.75rem;
		cursor: pointer;
		padding: 0.1rem 0.25rem;
		line-height: 1;
	}

	.furina-agent-bubble-close:hover {
		opacity: 1;
	}

	.furina-agent-bubble-text {
		margin: 0;
		font-size: 0.78rem;
		line-height: 1.55;
	}

	.furina-capsule.is-ready.is-agent .furina-ring {
		background: conic-gradient(
			from var(--furina-angle),
			#a855f7 0deg,
			#38bdf8 90deg,
			#f59e0b 180deg,
			#ec4899 270deg,
			#a855f7 360deg
		);
	}

	.furina-agent-card {
		padding: 0.95rem 1.1rem;
		border-radius: 1rem;
		background: linear-gradient(
			135deg,
			rgba(168, 85, 247, 0.14),
			rgba(56, 189, 248, 0.14),
			rgba(245, 158, 11, 0.1)
		);
		border: 1px solid rgba(168, 85, 247, 0.35);
	}

	:global(.dark) .furina-agent-card {
		background: linear-gradient(
			135deg,
			rgba(168, 85, 247, 0.22),
			rgba(56, 189, 248, 0.16),
			rgba(245, 158, 11, 0.12)
		);
		border-color: rgba(192, 132, 252, 0.36);
	}

	.furina-agent-card-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.furina-agent-card-badge {
		font-size: 0.76rem;
		font-weight: 700;
		color: #7c3aed;
	}

	:global(.dark) .furina-agent-card-badge {
		color: #e9d5ff;
	}

	.furina-agent-token {
		padding: 0.12rem 0.5rem;
		border-radius: 9999px;
		font-size: 0.72rem;
		font-weight: 600;
		background: rgba(168, 85, 247, 0.14);
		color: #6d28d9;
	}

	:global(.dark) .furina-agent-token {
		background: rgba(192, 132, 252, 0.2);
		color: #f3e8ff;
	}

	.furina-agent-card-note {
		margin: 0.3rem 0 0;
		font-size: 0.9rem;
		line-height: 1.75;
		font-weight: 500;
	}

	/* 严格 2:1 饱满大胶囊 */
	.furina-capsule {
		position: relative;
		width: 204px;
		aspect-ratio: 2 / 1;
		border-radius: 9999px;
		border: 0;
		padding: 2.5px;
		background: transparent;
		cursor: default;
		pointer-events: auto;
		isolation: isolate;
		transition:
			transform 0.35s cubic-bezier(0.22, 1, 0.36, 1),
			filter 0.35s ease;
		outline: none;
		-webkit-tap-highlight-color: transparent;
	}

	@media (max-width: 767px) {
		.furina-who-host {
			left: 0.75rem;
			bottom: 0.75rem;
		}
		.furina-capsule {
			width: 156px;
		}
		.furina-title {
			font-size: 0.8rem;
		}
		.furina-sub {
			font-size: 0.62rem;
			max-width: 132px;
		}
	}

	.furina-capsule.is-ready {
		cursor: pointer;
	}

	.furina-capsule.is-ready:hover {
		transform: translateY(-2px) scale(1.025);
	}

	.furina-capsule.is-ready:active {
		transform: translateY(0) scale(0.98);
	}

	.furina-capsule:focus-visible {
		box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.55);
	}

	/* 外部水韵弥散光晕（完成后点亮） */
	.furina-glow {
		position: absolute;
		inset: -3px;
		border-radius: inherit;
		z-index: -2;
		opacity: 0;
		background: conic-gradient(
			from var(--furina-angle),
			rgba(56, 189, 248, 0.72),
			rgba(99, 102, 241, 0.65),
			rgba(168, 85, 247, 0.55),
			rgba(125, 211, 252, 0.78),
			rgba(37, 99, 235, 0.68),
			rgba(56, 189, 248, 0.72)
		);
		filter: blur(14px);
		transition: opacity 0.8s ease;
		pointer-events: none;
	}

	.furina-capsule.is-ready .furina-glow {
		opacity: 0.72;
		animation: furina-rotate 5.5s linear infinite;
	}

	.furina-capsule.is-ready:hover .furina-glow {
		opacity: 0.95;
	}

	/* Gemini 式流动水韵光边 */
	.furina-ring {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		z-index: -1;
		background: linear-gradient(
			135deg,
			rgba(148, 163, 184, 0.35),
			rgba(56, 189, 248, 0.28),
			rgba(148, 163, 184, 0.35)
		);
		transition: opacity 0.6s ease;
	}

	.furina-capsule.is-scanning .furina-ring {
		animation: furina-pulse-border 2.2s ease-in-out infinite;
	}

	.furina-capsule.is-ready .furina-ring {
		background: conic-gradient(
			from var(--furina-angle),
			#38bdf8 0deg,
			#3b82f6 65deg,
			#818cf8 135deg,
			#c084fc 200deg,
			#7dd3fc 275deg,
			#38bdf8 360deg
		);
		animation: furina-rotate 4.5s linear infinite;
	}

	/* 胶囊内层磨砂本体 */
	.furina-surface {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		border-radius: inherit;
		overflow: hidden;
		background: color-mix(in srgb, var(--card-bg, #ffffff) 88%, rgba(224, 242, 254, 0.55));
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		box-shadow:
			inset 0 1px 1px rgba(255, 255, 255, 0.55),
			0 6px 18px rgba(15, 23, 42, 0.08);
		transition: background 0.5s ease, box-shadow 0.5s ease;
	}

	:global(.dark) .furina-surface {
		background: color-mix(in srgb, var(--card-bg, #18181b) 88%, rgba(30, 58, 138, 0.38));
		box-shadow:
			inset 0 1px 1px rgba(186, 230, 253, 0.16),
			0 8px 22px rgba(2, 6, 23, 0.45);
	}

	/* 内部水韵波光（caustics） */
	.furina-caustics {
		position: absolute;
		inset: -30%;
		opacity: 0;
		background:
			radial-gradient(circle at 24% 32%, rgba(56, 189, 248, 0.32), transparent 52%),
			radial-gradient(circle at 78% 70%, rgba(129, 140, 248, 0.28), transparent 54%),
			radial-gradient(circle at 55% 20%, rgba(192, 132, 252, 0.2), transparent 48%);
		transition: opacity 0.8s ease;
		pointer-events: none;
	}

	.furina-capsule.is-ready .furina-caustics {
		opacity: 1;
		animation: furina-water-drift 6.5s ease-in-out infinite alternate;
	}

	/* 丝绸扫光 */
	.furina-shimmer {
		position: absolute;
		inset: 0;
		opacity: 0;
		background: linear-gradient(
			110deg,
			transparent 25%,
			rgba(255, 255, 255, 0.42) 48%,
			rgba(186, 230, 253, 0.3) 54%,
			transparent 75%
		);
		transform: translateX(-120%);
		pointer-events: none;
	}

	:global(.dark) .furina-shimmer {
		background: linear-gradient(
			110deg,
			transparent 25%,
			rgba(186, 230, 253, 0.18) 48%,
			rgba(129, 140, 248, 0.18) 54%,
			transparent 75%
		);
	}

	.furina-capsule.is-ready .furina-shimmer {
		opacity: 1;
		animation: furina-sweep 3.8s ease-in-out infinite;
	}

	/* 文本与图标布局 */
	.furina-content {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.2rem;
		padding: 0.5rem 1rem;
		text-align: center;
	}

	.furina-badge-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.25rem;
		height: 1.25rem;
		color: #0284c7;
	}

	:global(.dark) .furina-badge-icon {
		color: #7dd3fc;
	}

	.furina-spin {
		width: 1.15rem;
		height: 1.15rem;
		animation: furina-bob 1.8s ease-in-out infinite;
	}

	.furina-sparkle {
		width: 1.2rem;
		height: 1.2rem;
		animation: furina-twinkle 2.6s ease-in-out infinite;
	}

	.furina-title {
		font-size: 0.92rem;
		font-weight: 700;
		letter-spacing: 0.02em;
		line-height: 1.25;
		color: #0f172a;
	}

	:global(.dark) .furina-title {
		color: #f0f9ff;
	}

	.furina-capsule.is-ready .furina-title {
		background: linear-gradient(95deg, #0369a1, #2563eb, #7c3aed, #0284c7);
		background-size: 220% auto;
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		animation: furina-text-flow 4.5s linear infinite;
	}

	:global(.dark) .furina-capsule.is-ready .furina-title {
		background: linear-gradient(95deg, #7dd3fc, #93c5fd, #c4b5fd, #67e8f9);
		background-size: 220% auto;
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}

	.furina-sub {
		font-size: 0.68rem;
		line-height: 1.2;
		color: rgba(15, 23, 42, 0.58);
		max-width: 170px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	:global(.dark) .furina-sub {
		color: rgba(224, 242, 254, 0.66);
	}

	/* ================= 磨砂玻璃弹窗 ================= */
	.furina-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 9999;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgba(15, 23, 42, 0.42);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
	}

	.furina-modal {
		position: relative;
		width: min(740px, 100%);
		max-height: min(86vh, 840px);
		display: flex;
		flex-direction: column;
		border-radius: 1.35rem;
		overflow: hidden;
		background: rgba(255, 255, 255, 0.84);
		backdrop-filter: blur(26px) saturate(160%);
		-webkit-backdrop-filter: blur(26px) saturate(160%);
		border: 1px solid rgba(125, 211, 252, 0.48);
		box-shadow:
			0 24px 64px rgba(15, 23, 42, 0.22),
			0 0 0 1px rgba(255, 255, 255, 0.45) inset;
		color: #0f172a;
	}

	/* 复用友链点击弹窗 (FriendExitDialog) 的打开/关闭缓动曲线与位移过渡 */
	@media (prefers-reduced-motion: no-preference) {
		.furina-modal-backdrop,
		.furina-modal {
			--furina-dialog-ease: var(--ease-decelerate);
			--furina-dialog-duration: var(--duration-slow);
			opacity: 0;
			transition:
				opacity var(--furina-dialog-duration) var(--furina-dialog-ease),
				translate var(--furina-dialog-duration) var(--furina-dialog-ease),
				background-color var(--duration-normal) var(--ease-standard);
		}

		.furina-modal {
			translate: 0 var(--translate-md);
		}

		.furina-modal-backdrop[data-open]:not([data-closing]),
		.furina-modal[data-open]:not([data-closing]) {
			--furina-dialog-ease: var(--ease-accelerate);
			--furina-dialog-duration: var(--duration-medium);
			opacity: 1;
		}

		.furina-modal[data-open]:not([data-closing]) {
			translate: 0 0;
		}

		@starting-style {
			.furina-modal-backdrop[data-open]:not([data-closing]),
			.furina-modal[data-open]:not([data-closing]) {
				opacity: 0;
			}

			.furina-modal[data-open]:not([data-closing]) {
				translate: 0 var(--translate-md);
			}
		}
	}

	:global(.dark) .furina-modal {
		background: rgba(15, 23, 42, 0.84);
		border-color: rgba(56, 189, 248, 0.32);
		box-shadow:
			0 24px 70px rgba(2, 6, 23, 0.65),
			0 0 0 1px rgba(186, 230, 253, 0.08) inset;
		color: #f1f5f9;
	}

	.furina-modal-aurora {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 3px;
		background: linear-gradient(90deg, #38bdf8, #3b82f6, #818cf8, #c084fc, #38bdf8);
		background-size: 200% 100%;
		animation: furina-text-flow 5s linear infinite;
	}

	.furina-modal-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		padding: 1.25rem 1.35rem 0.9rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.18);
	}

	.furina-modal-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.18rem 0.6rem;
		border-radius: 9999px;
		font-size: 0.72rem;
		font-weight: 600;
		color: #0369a1;
		background: rgba(56, 189, 248, 0.16);
		margin-bottom: 0.4rem;
	}

	:global(.dark) .furina-modal-pill {
		color: #7dd3fc;
		background: rgba(56, 189, 248, 0.18);
	}

	.furina-modal-title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.45rem 0.7rem;
	}

	.furina-modal-heading h3 {
		margin: 0;
		font-size: 1.25rem;
		font-weight: 800;
		line-height: 1.3;
	}

	.furina-coords-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		padding: 0.16rem 0.55rem;
		border-radius: 9999px;
		font-size: 0.76rem;
		font-weight: 600;
		color: #0369a1;
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.28);
		line-height: 1.35;
	}

	:global(.dark) .furina-coords-badge {
		color: #7dd3fc;
		background: rgba(56, 189, 248, 0.14);
		border-color: rgba(56, 189, 248, 0.28);
	}

	.furina-modal-meta {
		margin: 0.25rem 0 0;
		font-size: 0.76rem;
		color: rgba(15, 23, 42, 0.56);
	}

	:global(.dark) .furina-modal-meta {
		color: rgba(226, 232, 240, 0.62);
	}

	.furina-modal-actions {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-shrink: 0;
	}

	.furina-icon-btn {
		padding: 0.38rem 0.7rem;
		border-radius: 9999px;
		border: 1px solid rgba(148, 163, 184, 0.28);
		background: rgba(255, 255, 255, 0.55);
		color: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
		transition: all 0.2s ease;
	}

	:global(.dark) .furina-icon-btn {
		background: rgba(30, 41, 59, 0.65);
		border-color: rgba(148, 163, 184, 0.22);
	}

	.furina-icon-btn:hover {
		border-color: rgba(56, 189, 248, 0.65);
		color: #0284c7;
	}

	:global(.dark) .furina-icon-btn:hover {
		color: #7dd3fc;
	}

	.furina-icon-btn.is-active {
		background: rgba(56, 189, 248, 0.2);
		border-color: rgba(56, 189, 248, 0.65);
		color: #0369a1;
	}

	:global(.dark) .furina-icon-btn.is-active {
		color: #bae6fd;
	}

	.furina-close-btn {
		width: 2rem;
		height: 2rem;
		border-radius: 9999px;
		border: 1px solid rgba(148, 163, 184, 0.24);
		background: transparent;
		color: inherit;
		font-size: 0.85rem;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition: background 0.2s ease;
	}

	.furina-close-btn:hover {
		background: rgba(148, 163, 184, 0.18);
	}

	.furina-modal-body {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 1.1rem 1.35rem 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		scrollbar-width: thin;
		scrollbar-color: rgba(56, 189, 248, 0.34) transparent;
	}

	.furina-modal-body::-webkit-scrollbar {
		width: 8px;
	}

	.furina-modal-body::-webkit-scrollbar-track {
		background: transparent;
		margin: 8px 0;
	}

	.furina-modal-body::-webkit-scrollbar-button {
		display: none;
		height: 0;
		width: 0;
	}

	.furina-modal-body::-webkit-scrollbar-thumb {
		border-radius: 9999px;
		border: 2px solid transparent;
		background-clip: padding-box;
		background-color: rgba(56, 189, 248, 0.32);
		transition: background-color 0.2s ease;
	}

	.furina-modal-body::-webkit-scrollbar-thumb:hover {
		background-color: rgba(56, 189, 248, 0.58);
	}

	:global(.dark) .furina-modal-body {
		scrollbar-color: rgba(125, 211, 252, 0.28) transparent;
	}

	:global(.dark) .furina-modal-body::-webkit-scrollbar-thumb {
		background-color: rgba(125, 211, 252, 0.26);
	}

	:global(.dark) .furina-modal-body::-webkit-scrollbar-thumb:hover {
		background-color: rgba(125, 211, 252, 0.48);
	}

	.furina-section {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.furina-section-label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.8rem;
		font-weight: 700;
		color: rgba(15, 23, 42, 0.68);
	}

	:global(.dark) .furina-section-label {
		color: rgba(226, 232, 240, 0.74);
	}

	.furina-portrait-card {
		padding: 1rem 1.15rem;
		border-radius: 1rem;
		background: linear-gradient(
			135deg,
			rgba(224, 242, 254, 0.52),
			rgba(237, 233, 254, 0.42)
		);
		border: 1px solid rgba(125, 211, 252, 0.35);
	}

	:global(.dark) .furina-portrait-card {
		background: linear-gradient(
			135deg,
			rgba(14, 116, 144, 0.18),
			rgba(79, 70, 229, 0.16)
		);
		border-color: rgba(56, 189, 248, 0.22);
	}

	.furina-portrait-body {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.furina-portrait-text {
		margin: 0;
		font-size: 0.93rem;
		line-height: 1.88;
		letter-spacing: 0.005em;
		color: rgba(15, 23, 42, 0.66);
	}

	:global(.dark) .furina-portrait-text {
		color: rgba(226, 232, 240, 0.68);
	}

	.furina-portrait-text.is-warn {
		padding: 0.55rem 0.78rem;
		border-radius: 0.75rem;
		background: rgba(245, 158, 11, 0.12);
		border-left: 3px solid #f59e0b;
		color: rgba(15, 23, 42, 0.78);
	}

	:global(.dark) .furina-portrait-text.is-warn {
		background: rgba(245, 158, 11, 0.14);
		border-left-color: #fbbf24;
		color: rgba(241, 245, 249, 0.85);
	}

	.furina-seg-link {
		text-decoration: underline dotted;
		text-underline-offset: 3px;
	}

	.furina-flag {
		display: inline-block;
		width: 17px;
		height: 12px;
		border-radius: 2px;
		object-fit: cover;
		vertical-align: -1px;
		margin: 0 4px 0 2px;
		box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.12);
	}

	/* 复刻原版 who-are-you 填空式荧光笔高亮：全文所有动态答案统一风格，跨行自然不断裂 */
	.furina-seg-highlight {
		display: inline;
		padding: 0 2px;
		margin: 0 1px;
		font-weight: 600;
		color: #0f172a;
		border-radius: 3px;
		background: linear-gradient(transparent 58%, rgba(56, 189, 248, 0.28) 58%);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
		transition: background-color 0.15s ease;
	}

	.furina-seg-highlight:hover {
		background: rgba(56, 189, 248, 0.22);
	}

	:global(.dark) .furina-seg-highlight {
		color: #f8fafc;
		background: linear-gradient(transparent 58%, rgba(56, 189, 248, 0.34) 58%);
	}

	:global(.dark) .furina-seg-highlight:hover {
		background: rgba(56, 189, 248, 0.26);
	}

	.furina-seg-blur {
		filter: blur(6px);
		user-select: none;
		transition: filter 0.2s ease;
	}

	.furina-seg-blur:hover {
		filter: blur(0);
	}

	/* 浏览器指纹 ID 卡片（复刻原站同心圆图腾与回访记忆） */
	.furina-fp-card {
		position: relative;
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.95rem 2.2rem 0.95rem 1rem;
		border-radius: 1rem;
		background: linear-gradient(
			135deg,
			rgba(240, 249, 255, 0.78),
			rgba(224, 242, 254, 0.45)
		);
		border: 1px solid rgba(56, 189, 248, 0.34);
	}

	:global(.dark) .furina-fp-card {
		background: linear-gradient(
			135deg,
			rgba(12, 74, 110, 0.28),
			rgba(30, 41, 59, 0.56)
		);
		border-color: rgba(56, 189, 248, 0.28);
	}

	.furina-fp-forget {
		position: absolute;
		top: 0.65rem;
		right: 0.65rem;
		width: 1.65rem;
		height: 1.65rem;
		border-radius: 9999px;
		border: 1px solid transparent;
		background: transparent;
		color: rgba(15, 23, 42, 0.45);
		font-size: 0.78rem;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition: all 0.2s ease;
	}

	.furina-fp-forget[hidden] {
		display: none;
	}

	.furina-fp-forget:hover {
		color: #0f172a;
		background: rgba(148, 163, 184, 0.16);
		border-color: rgba(148, 163, 184, 0.25);
	}

	:global(.dark) .furina-fp-forget {
		color: rgba(203, 213, 225, 0.5);
	}

	:global(.dark) .furina-fp-forget:hover {
		color: #f8fafc;
		background: rgba(148, 163, 184, 0.18);
	}

	.furina-fp-art-wrap {
		flex: none;
		width: 60px;
		height: 60px;
		display: grid;
		place-items: center;
	}

	.furina-fp-art {
		width: 60px;
		height: 60px;
		fill: #0284c7;
		stroke: #0284c7;
		stroke-width: 1.75;
		stroke-linecap: round;
	}

	:global(.dark) .furina-fp-art {
		fill: #38bdf8;
		stroke: #38bdf8;
	}

	.furina-fp-art path {
		fill: none;
	}

	.furina-fp-rand-disc {
		width: 54px;
		height: 54px;
		border-radius: 50%;
		background: repeating-conic-gradient(
			rgba(56, 189, 248, 0.32) 0 10deg,
			transparent 10deg 20deg
		);
	}

	.furina-fp-body {
		min-width: 0;
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
	}

	.furina-fp-label-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.furina-fp-label {
		font-size: 0.74rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		color: rgba(15, 23, 42, 0.56);
	}

	:global(.dark) .furina-fp-label {
		color: rgba(203, 213, 225, 0.64);
	}

	.furina-fp-copy-pill {
		padding: 0.08rem 0.45rem;
		border-radius: 9999px;
		border: 1px solid rgba(56, 189, 248, 0.32);
		background: rgba(56, 189, 248, 0.1);
		color: #0369a1;
		font-size: 0.68rem;
		font-weight: 600;
		cursor: pointer;
		transition: background 0.15s ease;
	}

	.furina-fp-copy-pill:hover {
		background: rgba(56, 189, 248, 0.2);
	}

	:global(.dark) .furina-fp-copy-pill {
		color: #7dd3fc;
	}

	.furina-fp-id {
		font-size: 1.18rem;
		font-weight: 800;
		letter-spacing: 0.02em;
		line-height: 1.3;
		color: #0f172a;
		overflow-wrap: anywhere;
	}

	:global(.dark) .furina-fp-id {
		color: #f8fafc;
	}

	.furina-fp-card.is-rand .furina-fp-id {
		font-size: 0.95rem;
		font-family: inherit;
	}

	.furina-fp-note {
		font-size: 0.76rem;
		color: rgba(15, 23, 42, 0.55);
	}

	:global(.dark) .furina-fp-note {
		color: rgba(203, 213, 225, 0.62);
	}

	.furina-fp-return {
		margin-top: 0.22rem;
		font-size: 0.81rem;
		line-height: 1.5;
		color: rgba(15, 23, 42, 0.84);
	}

	:global(.dark) .furina-fp-return {
		color: rgba(241, 245, 249, 0.88);
	}

	.furina-stab-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.furina-stab-toggle {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.18rem 0.55rem;
		border: 0;
		border-radius: 9999px;
		background: transparent;
		color: #0369a1;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.furina-stab-toggle:hover {
		background: rgba(56, 189, 248, 0.1);
	}

	:global(.dark) .furina-stab-toggle {
		color: #7dd3fc;
	}

	.furina-stab-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.furina-stab-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.22rem 0.58rem;
		border-radius: 9999px;
		font-size: 0.73rem;
		background: rgba(16, 185, 129, 0.12);
		color: #047857;
		border: 1px solid rgba(16, 185, 129, 0.25);
	}

	:global(.dark) .furina-stab-chip {
		color: #6ee7b7;
		background: rgba(16, 185, 129, 0.15);
	}

	.furina-stab-chip.is-diff {
		background: rgba(245, 158, 11, 0.14);
		color: #b45309;
		border-color: rgba(245, 158, 11, 0.32);
	}

	:global(.dark) .furina-stab-chip.is-diff {
		color: #fcd34d;
	}

	@media (max-width: 520px) {
		.furina-fp-card {
			align-items: flex-start;
		}
		.furina-fp-art-wrap,
		.furina-fp-art {
			width: 48px;
			height: 48px;
		}
		.furina-fp-id {
			font-size: 1rem;
		}
	}

	/* 速览四宫格 */
	.furina-quick-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.65rem;
	}

	@media (max-width: 560px) {
		.furina-quick-grid {
			grid-template-columns: 1fr;
		}
		.furina-modal-header {
			flex-direction: column;
		}
	}

	.furina-quick-card {
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
		padding: 0.78rem 0.9rem;
		border-radius: 0.9rem;
		background: rgba(255, 255, 255, 0.56);
		border: 1px solid rgba(148, 163, 184, 0.2);
	}

	:global(.dark) .furina-quick-card {
		background: rgba(30, 41, 59, 0.52);
		border-color: rgba(148, 163, 184, 0.14);
	}

	.furina-quick-label {
		font-size: 0.72rem;
		color: rgba(15, 23, 42, 0.54);
	}

	:global(.dark) .furina-quick-label {
		color: rgba(203, 213, 225, 0.62);
	}

	.furina-quick-value {
		font-size: 0.9rem;
		font-weight: 700;
		word-break: break-word;
	}

	.furina-quick-sub {
		font-size: 0.74rem;
		color: rgba(15, 23, 42, 0.62);
		word-break: break-word;
	}

	:global(.dark) .furina-quick-sub {
		color: rgba(203, 213, 225, 0.68);
	}

	.furina-mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	}

	/* 矛盾检查列表 */
	.furina-count-pill {
		padding: 0.1rem 0.5rem;
		border-radius: 9999px;
		font-size: 0.7rem;
		font-weight: 600;
	}

	.furina-count-pill.is-warn {
		background: rgba(245, 158, 11, 0.16);
		color: #b45309;
	}

	:global(.dark) .furina-count-pill.is-warn {
		color: #fcd34d;
	}

	.furina-count-pill.is-ok {
		background: rgba(16, 185, 129, 0.16);
		color: #047857;
	}

	:global(.dark) .furina-count-pill.is-ok {
		color: #6ee7b7;
	}

	.furina-check-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.furina-check-item {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.7rem 0.85rem;
		border-radius: 0.85rem;
		background: rgba(255, 255, 255, 0.55);
		border: 1px solid rgba(148, 163, 184, 0.2);
	}

	:global(.dark) .furina-check-item {
		background: rgba(30, 41, 59, 0.5);
		border-color: rgba(148, 163, 184, 0.15);
	}

	.furina-check-dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 9999px;
		margin-top: 0.36rem;
		flex-shrink: 0;
		background: #38bdf8;
	}

	.furina-check-item[data-severity="warn"] .furina-check-dot {
		background: #f59e0b;
		box-shadow: 0 0 8px rgba(245, 158, 11, 0.65);
	}

	.furina-check-item[data-severity="ok"] .furina-check-dot {
		background: #10b981;
		box-shadow: 0 0 8px rgba(16, 185, 129, 0.55);
	}

	.furina-check-title {
		font-size: 0.86rem;
		font-weight: 700;
	}

	.furina-check-detail {
		font-size: 0.78rem;
		line-height: 1.5;
		color: rgba(15, 23, 42, 0.68);
		margin-top: 0.12rem;
	}

	:global(.dark) .furina-check-detail {
		color: rgba(203, 213, 225, 0.74);
	}

	/* 展开全部明细按钮 */
	.furina-expand-btn {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.72rem 0.95rem;
		border-radius: 0.85rem;
		border: 1px dashed rgba(56, 189, 248, 0.45);
		background: rgba(56, 189, 248, 0.07);
		color: #0369a1;
		font-size: 0.84rem;
		font-weight: 700;
		cursor: pointer;
		transition: background 0.2s ease;
	}

	:global(.dark) .furina-expand-btn {
		color: #7dd3fc;
		background: rgba(56, 189, 248, 0.1);
	}

	.furina-expand-btn:hover {
		background: rgba(56, 189, 248, 0.14);
	}

	.furina-chevron {
		display: inline-block;
		transition: transform 0.2s ease;
	}

	.furina-chevron.is-open {
		transform: rotate(180deg);
	}

	.furina-details-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		margin-top: 0.35rem;
	}

	.furina-group-title {
		font-size: 0.76rem;
		font-weight: 700;
		color: #0284c7;
		margin-bottom: 0.35rem;
	}

	:global(.dark) .furina-group-title {
		color: #7dd3fc;
	}

	.furina-sniffer-list {
		display: flex;
		flex-direction: column;
		border-radius: 0.85rem;
		overflow: hidden;
		border: 1px solid rgba(148, 163, 184, 0.18);
		background: rgba(255, 255, 255, 0.46);
	}

	:global(.dark) .furina-sniffer-list {
		background: rgba(30, 41, 59, 0.42);
		border-color: rgba(148, 163, 184, 0.14);
	}

	.furina-sniffer-row {
		display: grid;
		grid-template-columns: minmax(115px, 34%) 1fr;
		gap: 0.75rem;
		padding: 0.58rem 0.85rem;
		font-size: 0.8rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
	}

	.furina-sniffer-row:last-child {
		border-bottom: 0;
	}

	.furina-sniffer-label {
		color: rgba(15, 23, 42, 0.62);
		font-weight: 600;
	}

	:global(.dark) .furina-sniffer-label {
		color: rgba(203, 213, 225, 0.68);
	}

	.furina-sniffer-value {
		font-weight: 600;
		word-break: break-word;
	}

	.furina-sniffer-detail {
		font-size: 0.72rem;
		color: rgba(15, 23, 42, 0.52);
		margin-top: 0.12rem;
		word-break: break-word;
	}

	:global(.dark) .furina-sniffer-detail {
		color: rgba(203, 213, 225, 0.58);
	}

	.furina-modal-footer {
		padding: 0.7rem 1.35rem;
		border-top: 1px solid rgba(148, 163, 184, 0.16);
		font-size: 0.72rem;
		text-align: center;
		color: rgba(15, 23, 42, 0.54);
	}

	:global(.dark) .furina-modal-footer {
		color: rgba(203, 213, 225, 0.58);
	}

	.furina-modal-footer a {
		color: #0284c7;
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	:global(.dark) .furina-modal-footer a {
		color: #7dd3fc;
	}

	/* ================= 关键帧动画 ================= */
	@keyframes furina-rotate {
		to {
			--furina-angle: 360deg;
		}
	}

	@keyframes furina-pulse-border {
		0%,
		100% {
			opacity: 0.55;
		}
		50% {
			opacity: 1;
		}
	}

	@keyframes furina-water-drift {
		0% {
			transform: translate(-6%, -4%) scale(1);
		}
		50% {
			transform: translate(5%, 4%) scale(1.08);
		}
		100% {
			transform: translate(-3%, 6%) scale(1.02);
		}
	}

	@keyframes furina-sweep {
		0%,
		20% {
			transform: translateX(-125%);
		}
		58%,
		100% {
			transform: translateX(125%);
		}
	}

	@keyframes furina-text-flow {
		to {
			background-position: 220% center;
		}
	}

	@keyframes furina-bob {
		0%,
		100% {
			transform: translateY(0) scale(1);
			opacity: 0.78;
		}
		50% {
			transform: translateY(-2px) scale(1.06);
			opacity: 1;
		}
	}

	@keyframes furina-twinkle {
		0%,
		100% {
			transform: scale(1) rotate(0deg);
			opacity: 0.9;
		}
		50% {
			transform: scale(1.14) rotate(12deg);
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.furina-glow,
		.furina-ring,
		.furina-caustics,
		.furina-shimmer,
		.furina-title,
		.furina-spin,
		.furina-sparkle,
		.furina-modal-aurora {
			animation: none !important;
		}
	}
</style>
