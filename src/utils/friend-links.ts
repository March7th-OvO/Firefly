import { friendsPageConfig, getEnabledFriends } from "@/config";
import type { FFLink, FriendLink } from "@/types/friendsConfig";

function isHttpUrl(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^https?:\/\//i.test(value) &&
		URL.canParse(value)
	);
}

function isFFLink(value: unknown): value is FFLink {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return false;
	}

	const link = value as Partial<FFLink>;
	return (
		typeof link.title === "string" &&
		link.title.trim().length > 0 &&
		isHttpUrl(link.imgurl) &&
		typeof link.desc === "string" &&
		link.desc.trim().length > 0 &&
		isHttpUrl(link.siteurl) &&
		(link.tags === undefined ||
			(Array.isArray(link.tags) &&
				link.tags.every((tag) => typeof tag === "string")))
	);
}

export async function resolveFriends(): Promise<FriendLink[]> {
	const remote = friendsPageConfig.remote;
	// 开发时可覆盖远程地址，供本地联调使用。
	const devUrl = import.meta.env.DEV
		? import.meta.env.REMOTE_FRIEND_LINKS_URL?.trim()
		: undefined;
	const url = devUrl || (remote?.enable ? remote.url.trim() : "");
	if (!url) return getEnabledFriends();

	try {
		const response = await fetch(url, {
			headers: { Accept: "application/json" },
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) throw new Error(`HTTP ${response.status}`);

		const data: unknown = await response.json();
		// 校验整批响应，合法的空数组也直接用于渲染。
		if (!Array.isArray(data) || !data.every(isFFLink)) {
			throw new Error("Invalid FFLink response");
		}

		return getEnabledFriends(
			data.map((link) => ({
				title: link.title,
				imgurl: link.imgurl,
				desc: link.desc,
				siteurl: link.siteurl,
				tags: link.tags ?? [],
				weight: 0,
				enabled: true,
			})),
		);
	} catch (error) {
		console.warn("[Remote Friends] Failed to fetch remote links:", error);
		return getEnabledFriends();
	}
}
