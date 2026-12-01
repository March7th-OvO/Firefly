// 通过粘贴友链卡片文本或命令行参数，自动添加友链到 src/config/friendsConfig.ts
// 用法1：pnpm new-friend --name "名称" --url https://... --avatar https://... --desc "简介"
// 用法2：pnpm new-friend （然后把别人发的友链信息整段粘贴到终端，按 Ctrl+Z 回车结束 / 或用管道输入）
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, "../src/config/friendsConfig.ts");

// 字段关键词映射（支持各种常见叫法）
const LABELS = {
	title: ["站点名称", "名称", "站点", "名字", "blog name", "site name"],
	siteurl: [
		"站点链接",
		"域名",
		"链接",
		"网站",
		"站点地址",
		"homepage",
		"url",
		"site",
	],
	imgurl: ["头像链接", "头像", "avatar", "icon"],
	desc: ["站点描述", "简介", "介绍", "描述", "description", "desc", "slogan"],
};

function parsePasted(text) {
	const fields = {};
	const lines = text.split(/\r?\n/);
	for (const line of lines) {
		// 匹配 "标签: 值" / "标签：值"
		const m = line.match(/^[\s*-]*(?:[-•*]\s*)?([^:：]{1,12})[:：]\s*(.+?)\s*$/);
		if (!m) continue;
		const label = m[1].trim().toLowerCase();
		const value = m[2].trim().replace(/^`|`$/g, ""); // 去掉 markdown 反引号
		for (const [field, keys] of Object.entries(LABELS)) {
			if (keys.some((k) => label === k.toLowerCase()) && !fields[field]) {
				fields[field] = value;
			}
		}
	}
	return fields;
}

function parseArgs(argv) {
	const fields = {};
	for (let i = 0; i < argv.length; i += 2) {
		const key = argv[i].replace(/^--/, "").toLowerCase();
		const value = argv[i + 1]?.replace(/^`|`$/g, "");
		if (!value) continue;
		if (key === "name" || key === "title") fields.title = value;
		else if (key === "url" || key === "site") fields.siteurl = value;
		else if (key === "avatar" || key === "img") fields.imgurl = value;
		else if (key === "desc" || key === "description") fields.desc = value;
	}
	return fields;
}

async function readStdin() {
	const rl = readline.createInterface({ input: process.stdin });
	let text = "";
	process.stdin.setEncoding("utf8");
	for await (const chunk of process.stdin) text += chunk;
	rl.close();
	return text;
}

function insertFriend(fields) {
	const source = fs.readFileSync(CONFIG_PATH, "utf8");
	for (const required of ["title", "siteurl"]) {
		if (!fields[required]) {
			console.error(`缺少必要字段: ${required}`);
			process.exit(1);
		}
	}

	// 计算现有最小权重，新友链排最后
	const weights = [...source.matchAll(/weight:\s*(-?\d+)/g)].map((m) =>
		Number(m[1]),
	);
	const weight = weights.length ? Math.min(...weights) - 1 : 10;

	const block = [
		"\t{",
		`\t\ttitle: ${JSON.stringify(fields.title)},`,
		`\t\timgurl: ${JSON.stringify(fields.imgurl ?? "")},`,
		`\t\tdesc: ${JSON.stringify(fields.desc ?? "")},`,
		`\t\tsiteurl: ${JSON.stringify(fields.siteurl)},`,
		`\t\ttags: ["Blog"],`,
		`\t\tweight: ${weight},`,
		`\t\tenabled: true,`,
		"\t},",
	];

	// 插入到 friendsConfig 数组末尾（最后一个 "];" 之前）
	const idx = source.lastIndexOf("];");
	if (idx === -1) {
		console.error("未找到 friendsConfig 数组结尾");
		process.exit(1);
	}
	const next = source.slice(0, idx) + block.join("\n") + "\n" + source.slice(idx);
	fs.writeFileSync(CONFIG_PATH, next, "utf8");
	console.log(`已添加友链: ${fields.title}（weight: ${weight}）`);
	console.log(`文件: ${path.relative(process.cwd(), CONFIG_PATH)}`);
}

const args = process.argv.slice(2);
if (args.length) {
	insertFriend(parseArgs(args));
} else {
	console.log("请粘贴友链信息（标签+值格式），输入完成后按 Enter 结束：");
	const text = await readStdin();
	const fields = parsePasted(text);
	if (!Object.keys(fields).length) {
		console.error("未能从输入中解析出任何字段，示例：\n站点名称: 萌博客\n站点链接: https://moe.blog\n简介: 萌萌的萌博客\n头像: https://moe.blog/tx.jpg");
		process.exit(1);
	}
	insertFriend(fields);
}
