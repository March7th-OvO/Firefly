import type { FriendLink, FriendsPageConfig } from "../types/friendsConfig";

// 可以在src/content/spec/friends.md中编写友链页面下方的自定义内容

// 友链目录和公开接口部署在不同域名，来源入口应指向目录。
export const fufuLinksDirectory = {
	url: "https://furina.blog",
	apiOrigin: "https://links.furina.blog",
};

// 友链页面配置
export const friendsPageConfig: FriendsPageConfig = {
	// 页面标题，如果留空则使用 i18n 中的翻译
	title: "",

	// 页面描述文本，如果留空则使用 i18n 中的翻译
	description: "",

	// 是否显示底部自定义内容（friends.mdx 中的内容）
	showCustomContent: true,

	// 是否显示评论区，需要先在commentConfig.ts启用评论系统
	showComment: true,

	// 是否开启随机排序配置，如果开启，就会忽略权重，构建时进行一次随机排序
	randomizeSort: false,

	// 远程 FFLink 接口，获取失败时使用下方的静态友链，默认关闭。
	// 本地开发可在 .env 中设置 REMOTE_FRIEND_LINKS_URL 直接联调
	remote: {
		enable: true,
		// 支持任何采用 FFLink 协议的供应商URL
		url: `${fufuLinksDirectory.apiOrigin}/api/v1/links`,
		// 开启后进入页面时可刷新构建快照，缓存有效期以秒为单位
		dynamic: true,
		cacheTTL: 240,
	},
};

// 友链配置
export const friendsConfig: FriendLink[] = [
	{
		title: "夏夜流萤",
		imgurl:
			"https://weavatar.com/avatar/d252655d40d6874417a720bad0a6c5f77f8f6a1fd2f882f8f338402dc37e4190?s=640",
		desc: "飞萤之火自无梦的长夜亮起，绽放在终竟的明天。",
		siteurl: "https://blog.cuteleaf.cn",
		tags: ["Blog"],
		weight: 10, // 权重，数字越大排序越靠前
		enabled: true, // 是否启用
	},
	{
		title: "Firefly Docs",
		imgurl: "https://docs-firefly.cuteleaf.cn/logo.png",
		desc: "Firefly主题模板文档",
		siteurl: "https://docs-firefly.cuteleaf.cn",
		tags: ["Docs"],
		weight: 9,
		enabled: true,
	},
	{
		title: "Astro",
		imgurl: "https://avatars.githubusercontent.com/u/44914786?v=4&s=640",
		desc: "The web framework for content-driven websites. ⭐️ Star to support our work!",
		siteurl: "https://github.com/withastro/astro",
		tags: ["Framework"],
		weight: 8,
		enabled: true,
	},
	{
		title: "临渊羡鱼",
		imgurl: "https://x1anyu.cn/assets/images/avatar.png",
		desc: "久有羡鱼意，不甘空望川. 躬身耕岁月，步步赴清澜",
		siteurl: "https://x1anyu.cn",
		tags: ["Blog"],
		weight: 7,
		enabled: true,
	},
	{
		title: "风起",
		imgurl: "https://free.picui.cn/free/19515/2026/09/07/6a9e27c140a87.png",
		desc: "你未看此花时，此花与汝同归于寂",
		siteurl: "https://blog.windstart.top/",
		tags: ["Blog"],
		weight: 6,
		enabled: true,
	},
	{
		title: "萌博客",
		imgurl: "https://moe.blog/content/templates/NULL_Pro/images/tx.jpg",
		desc: "萌萌的萌博客，欢迎访问！",
		siteurl: "https://moe.blog",
		tags: ["Blog"],
		weight: 5,
		enabled: true,
	},
	{
		title: "Replow的小站",
		imgurl: "https://cdn.replow.org/media/site/258cdcb7507847d5b1ebf3d9542c7775.png",
		desc: "一个个人网站",
		siteurl: "https://www.replow.org/",
		tags: ["Blog"],
		weight: 4,
		enabled: true,
	},
	{
		title: "年华",
		imgurl: "https://q1.qlogo.cn/g?b=qq&nk=1323860289&s=640",
		desc: "分享生活和技术。",
		siteurl: "https://blog.amamo.top",
		tags: ["Blog"],
		weight: 3,
		enabled: true,
	},
	{
		title: "左沐の手册",
		imgurl: "https://tu.mstzuomu.space/file/头像/1786942479049_azumahead.jpg",
		desc: "热爱是拯救无趣人生的唯一途径",
		siteurl: "https://azuma.mstzuomu.space",
		tags: ["Blog"],
		weight: 2,
		enabled: true,
	},
	{
		title: "JustPureH2O",
		imgurl: "https://justpureh2o.cn/avatar.jpg",
		desc: "穷方圆平直之情，尽规矩准绳之用",
		siteurl: "https://justpureh2o.cn/",
		tags: ["Blog"],
		weight: 1,
		enabled: true,
	},
	{
		title: "户目怀南",
		imgurl: "https://blog.lernuo.tech/favicon/len-72.png",
		desc: "记录一些迟早会忘的事。",
		siteurl: "https://blog.lernuo.tech",
		tags: ["Blog"],
		weight: 0,
		enabled: true,
	},
];

// 获取指定来源中启用的友链并进行排序，默认使用静态配置
export const getEnabledFriends = (
	source: FriendLink[] = friendsConfig,
): FriendLink[] => {
	const friends = source.filter((friend) => friend.enabled);

	if (friendsPageConfig.randomizeSort) {
		return friends.sort(() => Math.random() - 0.5);
	}

	return friends.sort((a, b) => b.weight - a.weight);
};
