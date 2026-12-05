import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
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
			"Set to true to disable external requests, where supported.",
	},
});
