import { friendsPageConfig, getEnabledFriends } from "@/config";
import { fufuLinksDirectory } from "@/config/friendsConfig";
import type { FriendLink } from "@/types/friendsConfig";
import { fetchFFLinks, isHttpUrl, toFriendLinks } from "./fflink";

type RemoteFriendsSource = "remote" | "fufulinks";

type FriendsSnapshot = {
	items: FriendLink[];
	source: "local" | RemoteFriendsSource;
	fetchedAt?: number;
	refresh?: {
		url: string;
		cacheTTL: number;
		randomizeSort: boolean;
		source: RemoteFriendsSource;
	};
};

function getRemoteFriendsUrl(): string {
	const remote = friendsPageConfig.remote;
	// 开发时可覆盖构建快照的地址，供本地联调使用。
	const devUrl = import.meta.env.DEV
		? import.meta.env.REMOTE_FRIEND_LINKS_URL?.trim()
		: undefined;
	return devUrl || (remote?.enable ? remote.url.trim() : "");
}

export async function resolveFriendsSnapshot(): Promise<FriendsSnapshot> {
	const remote = friendsPageConfig.remote;
	const url = getRemoteFriendsUrl();
	if (!url) return { items: getEnabledFriends(), source: "local" };

	const endpoint = isHttpUrl(url) ? new URL(url) : undefined;
	// 其他 FFLink 接口和本地调试地址只标为通用远程来源。
	const source =
		endpoint?.origin === fufuLinksDirectory.apiOrigin ||
		endpoint?.origin === fufuLinksDirectory.url
			? "fufulinks"
			: "remote";

	let refresh: FriendsSnapshot["refresh"];
	if (remote?.enable && remote.dynamic && endpoint) {
		// 仅向浏览器传递可匿名访问的公开地址。
		if (!endpoint.username && !endpoint.password) {
			const ttl = remote.cacheTTL;
			refresh = {
				url: endpoint.href,
				cacheTTL:
					typeof ttl === "number" && Number.isFinite(ttl) && ttl > 0
						? ttl
						: 300,
				randomizeSort: friendsPageConfig.randomizeSort === true,
				source,
			};
		}
	}

	try {
		const links = await fetchFFLinks(url);
		return {
			items: getEnabledFriends(toFriendLinks(links)),
			source,
			fetchedAt: Date.now(),
			refresh,
		};
	} catch (error) {
		console.warn("[Remote Friends] Failed to fetch remote links:", error);
		return { items: getEnabledFriends(), source: "local", refresh };
	}
}

// 保留只需要友链列表的原有调用方式。
export async function resolveFriends(): Promise<FriendLink[]> {
	return (await resolveFriendsSnapshot()).items;
}
