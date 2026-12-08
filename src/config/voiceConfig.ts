import type { VoiceConfig } from "@/types/voiceConfig";

export const voiceConfig: VoiceConfig = {
	enable: true,
	character: {
		name: "芙宁娜",
		avatar: "/favicon/furinafans-192.png",
	},
	source: {
		voices: Array.from({ length: 5 }, (_, index) => {
			const id = String(index + 1).padStart(2, "0");
			return {
				id,
				text: "",
				src: `https://audio.fft.tf/voice/furina${id}.mp3`,
				tags: ["random"],
				weight: 1,
			};
		}),
	},
	playback: {
		defaultEnabled: false,
		volume: 0.8,
		randomEnabled: true,
		interval: [180, 300],
		avoidRepeat: 10,
		playOnEnable: true,
		pauseWhenHidden: true,
	},
	ducking: {
		enable: true,
		multiplier: 0.3,
		fadeDownMs: 300,
		fadeUpMs: 800,
	},
};
