import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
	PUB_HOSTNAME: {
		public: true,
		static: true,
		description:
			"The hostname used for analytics tracking (currently only used by Plausible).",
	},
	PUB_PLAUSIBLE_URL: {
		public: true,
		static: true,
		description:
			"URL for your Plausible Analytics instance (leave empty to disable analytics).",
	},
	PUB_ENV: {
		public: true,
		static: true,
		description:
			'Application environment: "production", "development", or "nightly".',
	},
	PUB_DISABLE_ALL_EXTERNAL_REQUESTS: {
		public: true,
		static: true,
		description:
			"Set to true to disable external requests, including Plausible Analytics.",
	},
});
