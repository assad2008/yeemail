import settingService from '../service/setting-service';
import userService from '../service/user-service';
import { timingSafeEqual } from '../utils/crypto-utils';
import { t } from '../i18n/i18n';

const dbInit = {
	async init(c) {

		const expected = c.env.jwt_secret;

		// jwt_secret 是 /init 唯一的凭证，未配置时必须 fail-closed。
		// 旧写法 c.req.header(...) !== c.env.jwt_secret 在两者都是 undefined 时
		// （没配 secret、也没带请求头）会判定相等，等于把迁移入口直接开放。
		if (!expected) {
			return c.text(t('jwtSecretMissing'), 500);
		}

		const secret = c.req.header('x-init-secret');

		if (!secret || !timingSafeEqual(secret, expected)) {
			return c.text('❌ JWT secret mismatch', 403);
		}

		await this.intDB(c);
		await this.v2_3DB(c);
		await this.v2_4DB(c);
		await this.v2_5DB(c);
		await this.v2_6DB(c);
		await this.v2_7DB(c);
		await this.v2_8DB(c);
		await this.v3_0DB(c);
		await this.v3_1DB(c);
		await this.v3_2DB(c);
		await this.v3_3DB(c);
		await this.v3_4DB(c);
		await this.v3_5DB(c);
		await this.v3_6DB(c);
		await this.v3_7DB(c);
		await this.v3_8DB(c);
		await this.v3_9DB(c);
		await this.v4_0DB(c);
		await this.v4_1DB(c);
		await this.v4_2DB(c);
		await this.v4_3DB(c);
		await this.v4_4DB(c);
		await this.v4_5DB(c);
		await this.v4_6DB(c);
		await this.v4_7DB(c);
		await this.v4_8DB(c);
		await this.v4_9DB(c);
		await this.v5_0DB(c);
		await this.v5_1DB(c);
		await this.v5_2DB(c);
		await this.v5_3DB(c);
		await this.v5_4DB(c);
		await this.v5_5DB(c);
		await this.v5_6DB(c);
		await this.v5_7DB(c);
		await userService.initAdmin(c);
		await settingService.refresh(c);
		return c.text('success');
	},

	async v5_7DB(c) {
		try {
			await c.env.db.prepare('ALTER TABLE otp_sms_setting ADD COLUMN mark_read INTEGER NOT NULL DEFAULT 0').run();
		} catch (error) {
			if (!error.message.includes('duplicate column name: mark_read')) throw error;
		}
	},

	async v5_6DB(c) {
		for (const [table, column, initial] of [['otp_sms_setting', 'detection_mode', 'rules'], ['otp_sms_job', 'detection_method', '']]) {
			try {
				await c.env.db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT NOT NULL DEFAULT '${initial}'`).run();
			} catch (error) {
				if (!error.message.includes(`duplicate column name: ${column}`)) throw error;
			}
		}
		await c.env.db.batch([
			c.env.db.prepare(`CREATE TABLE IF NOT EXISTS otp_detection (
				job_key TEXT PRIMARY KEY, email_id INTEGER NOT NULL, account_id INTEGER NOT NULL,
				sender TEXT NOT NULL, revision TEXT NOT NULL, created_at INTEGER NOT NULL,
				expires_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL, method TEXT NOT NULL DEFAULT '',
				pick TEXT NOT NULL DEFAULT ''
			)`),
			c.env.db.prepare('CREATE INDEX IF NOT EXISTS idx_otp_detection_reason ON otp_detection(reason, expires_at)'),
			c.env.db.prepare('CREATE INDEX IF NOT EXISTS idx_otp_detection_mail ON otp_detection(email_id)'),
			c.env.db.prepare('CREATE INDEX IF NOT EXISTS idx_otp_detection_time ON otp_detection(created_at)'),
			c.env.db.prepare(`CREATE TABLE IF NOT EXISTS otp_ai_request (
				job_key TEXT PRIMARY KEY, day TEXT NOT NULL, tokens INTEGER NOT NULL,
				fingerprint TEXT NOT NULL DEFAULT '', pick TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT ''
			)`),
			c.env.db.prepare('CREATE INDEX IF NOT EXISTS idx_otp_ai_request_day ON otp_ai_request(day)')
		]);
	},

	async v5_5DB(c) {
		for (const [table, name, definition] of [
			['otp_sms_setting', 'rules', "TEXT NOT NULL DEFAULT '[]'"],
			['otp_sms_job', 'sms_text', 'TEXT']
		]) {
			try {
				await c.env.db.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`).run();
			} catch (error) {
				if (!error.message.includes(`duplicate column name: ${name}`)) throw error;
			}
		}
	},

	async v5_4DB(c) {
		for (const column of [
			['mailbox', "TEXT NOT NULL DEFAULT ''"],
			['sender', "TEXT NOT NULL DEFAULT ''"],
			['delivery_status', "TEXT NOT NULL DEFAULT ''"],
			['delivery_code', 'INTEGER']
		]) {
			const [name, definition] = column;
			try {
				await c.env.db.prepare(`ALTER TABLE otp_sms_job ADD COLUMN ${name} ${definition}`).run();
			} catch (error) {
				if (!error.message.includes(`duplicate column name: ${name}`)) throw error;
			}
		}
		await c.env.db.prepare(`UPDATE otp_sms_job SET next_at = unixepoch()
			WHERE state = 'submitted' AND delivery_status = '' AND gateway_id <> '' AND next_at = 0
			AND created_at > unixepoch() - 86400`).run();
	},

	async v5_3DB(c) {
		try {
			await c.env.db.prepare('ALTER TABLE otp_sms_job ADD COLUMN account_id INTEGER NOT NULL DEFAULT 0').run();
		} catch (error) {
			if (!error.message.includes('duplicate column name: account_id')) throw error;
		}
		await c.env.db.batch([
			c.env.db.prepare(`CREATE TABLE IF NOT EXISTS otp_sms_mailbox (
				account_id INTEGER PRIMARY KEY NOT NULL,
				revision TEXT NOT NULL
			)`),
			c.env.db.prepare(`INSERT OR IGNORE INTO otp_sms_mailbox (account_id, revision)
				SELECT f.account_id, '' FROM otp_sms_setting s JOIN forward_source f ON f.source_id = s.source_id
				WHERE s.source_id <> 0 AND f.is_del = 0`),
			c.env.db.prepare(`UPDATE otp_sms_job AS j SET account_id = (
				SELECT f.account_id FROM forward_source f WHERE f.source_id = j.source_id
			), revision = CASE WHEN email_id <> 0 THEN revision || ':' ELSE revision END
				WHERE account_id = 0 AND source_id <> 0 AND EXISTS (
					SELECT 1 FROM forward_source f WHERE f.source_id = j.source_id
				)`),
			c.env.db.prepare('UPDATE otp_sms_setting SET source_id = 0 WHERE source_id <> 0')
		]);
	},

	async v5_2DB(c) {
		await c.env.db.batch([
			c.env.db.prepare(`CREATE TABLE IF NOT EXISTS otp_sms_setting (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				source_id INTEGER NOT NULL,
				phone TEXT NOT NULL,
				senders TEXT NOT NULL,
				enabled INTEGER NOT NULL,
				revision TEXT NOT NULL
			)`),
			c.env.db.prepare(`CREATE TABLE IF NOT EXISTS otp_sms_job (
				job_key TEXT PRIMARY KEY NOT NULL,
				source_id INTEGER NOT NULL,
				email_id INTEGER NOT NULL,
				revision TEXT NOT NULL,
				masked_phone TEXT NOT NULL,
				state TEXT NOT NULL DEFAULT 'pending',
				detail TEXT NOT NULL DEFAULT '',
				gateway_id TEXT NOT NULL DEFAULT '',
				attempts INTEGER NOT NULL DEFAULT 0,
				created_at INTEGER NOT NULL,
				expires_at INTEGER NOT NULL,
				next_at INTEGER NOT NULL
			)`),
			c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_otp_sms_due ON otp_sms_job(state, next_at)`),
			c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_otp_sms_history ON otp_sms_job(source_id, created_at DESC)`),
			c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_otp_sms_retention ON otp_sms_job(created_at)`)
		]);
	},

	async v5_1DB(c) {
		try {
			await c.env.db.prepare('ALTER TABLE user ADD COLUMN default_inbox_account_id INTEGER NOT NULL DEFAULT 0').run();
		} catch (error) {
			if (!error.message.includes('duplicate column name: default_inbox_account_id')) throw error;
		}
	},

	async v3_6DB(c) {
		try {
			// 保留当前的 1（关闭）和 2（开启），只转换旧版的关闭值和刷新间隔。
			await c.env.db.prepare(`
				UPDATE setting SET auto_refresh = CASE WHEN auto_refresh = 0 THEN 1 ELSE 2 END
				WHERE auto_refresh NOT IN (1, 2)
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN login_verify INTEGER NOT NULL DEFAULT 1`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN login_verify_count INTEGER NOT NULL DEFAULT 1`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.4：站点 Logo（系统设置里可配置）
	async v4_4DB(c) {
		try {
			await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN logo TEXT NOT NULL DEFAULT ''`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.5：补齐附件清理、验证记录与 Resend 回写依赖的索引（逐条执行，单条失败不影响其余）
	async v4_5DB(c) {
		for (const sql of [
			`CREATE INDEX IF NOT EXISTS idx_attachments_key ON attachments(key)`,
			`CREATE INDEX IF NOT EXISTS idx_attachments_user ON attachments(user_id)`,
			`CREATE INDEX IF NOT EXISTS idx_attachments_account ON attachments(account_id)`,
			`CREATE INDEX IF NOT EXISTS idx_verify_record_ip_type ON verify_record(ip, type)`,
			`CREATE INDEX IF NOT EXISTS idx_email_resend_email_id ON email(resend_email_id)`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}
	},

	// 5.0：转发式代收聚合（account.kind 区分普通账号/代收通道、forward_source 元数据、email.reply_to）
	async v5_0DB(c) {
		for (const sql of [
			`ALTER TABLE account ADD COLUMN kind INTEGER NOT NULL DEFAULT 0`,
			`ALTER TABLE email ADD COLUMN reply_to TEXT NOT NULL DEFAULT ''`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS forward_source (
						source_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						account_id INTEGER NOT NULL,
						provider TEXT NOT NULL DEFAULT 'custom',
						display_name TEXT NOT NULL DEFAULT '',
						source_email TEXT NOT NULL DEFAULT '',
						receive_email TEXT NOT NULL,
						color TEXT NOT NULL DEFAULT '#409EFF',
						status TEXT NOT NULL DEFAULT 'pending',
						auto_label_id INTEGER NOT NULL DEFAULT 0,
						reply_account_id INTEGER NOT NULL DEFAULT 0,
						strict_match INTEGER NOT NULL DEFAULT 0,
						verify_email_id INTEGER NOT NULL DEFAULT 0,
						received_count INTEGER NOT NULL DEFAULT 0,
						last_received_at DATETIME DEFAULT '',
						sort INTEGER NOT NULL DEFAULT 0,
						is_del INTEGER NOT NULL DEFAULT 0,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_forward_source_account ON forward_source(account_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_forward_source_user ON forward_source(user_id, is_del, sort, source_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_account_user_kind ON account(user_id, kind, is_del)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.9：Phase 4（语义检索开关、Scoped API Key）
	async v4_9DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS ai_api_key (
						key_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						name TEXT NOT NULL DEFAULT '',
						key_prefix TEXT NOT NULL DEFAULT '',
						key_hash TEXT NOT NULL,
						scopes TEXT NOT NULL DEFAULT 'mail:read',
						enabled INTEGER NOT NULL DEFAULT 1,
						last_used_time DATETIME,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_api_key_hash ON ai_api_key(key_hash)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_ai_api_key_user ON ai_api_key(user_id, enabled)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.prepare(
				`ALTER TABLE setting ADD COLUMN ai_semantic_switch INTEGER NOT NULL DEFAULT 1`
			).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.8：每日 AI 简报（结果表 + 开关/触发小时）
	async v4_8DB(c) {
		try {
			await c.env.db.prepare(`
				CREATE TABLE IF NOT EXISTS ai_digest (
					user_id INTEGER NOT NULL,
					day TEXT NOT NULL,
					content TEXT NOT NULL DEFAULT '',
					email_count INTEGER NOT NULL DEFAULT 0,
					status INTEGER NOT NULL DEFAULT 0,
					create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
					update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
					PRIMARY KEY (user_id, day)
				)
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		for (const sql of [
			`ALTER TABLE setting ADD COLUMN ai_digest_switch INTEGER NOT NULL DEFAULT 1`,
			`ALTER TABLE setting ADD COLUMN ai_digest_hour INTEGER NOT NULL DEFAULT 8`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}
	},

	// 4.7：AI 能力（入站结果、配额、用量、系统配置与 ai:use 权限）
	async v4_7DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS email_ai (
						email_id INTEGER PRIMARY KEY NOT NULL,
						user_id INTEGER NOT NULL DEFAULT 0,
						summary TEXT NOT NULL DEFAULT '',
						detail_summary TEXT NOT NULL DEFAULT '',
						category TEXT NOT NULL DEFAULT '',
						priority TEXT NOT NULL DEFAULT 'normal',
						otp_code TEXT NOT NULL DEFAULT '',
						magic_link TEXT NOT NULL DEFAULT '',
						magic_link_cross_domain INTEGER NOT NULL DEFAULT 0,
						entities TEXT NOT NULL DEFAULT '{}',
						phishing_risk TEXT NOT NULL DEFAULT 'safe',
						phishing_reason TEXT NOT NULL DEFAULT '',
						translations TEXT NOT NULL DEFAULT '{}',
						action_items TEXT NOT NULL DEFAULT '[]',
						model TEXT NOT NULL DEFAULT '',
						status INTEGER NOT NULL DEFAULT 0,
						error TEXT NOT NULL DEFAULT '',
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_ai_user_cat ON email_ai(user_id, category, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_ai_user_risk ON email_ai(user_id, phishing_risk)`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS ai_quota_daily (
						user_id INTEGER NOT NULL,
						day TEXT NOT NULL,
						active_count INTEGER NOT NULL DEFAULT 0,
						inbound_count INTEGER NOT NULL DEFAULT 0,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						PRIMARY KEY (user_id, day)
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS ai_usage_daily (
						id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL DEFAULT 0,
						day TEXT NOT NULL,
						action TEXT NOT NULL,
						provider TEXT NOT NULL DEFAULT 'workers_ai',
						model TEXT NOT NULL DEFAULT '',
						request_count INTEGER NOT NULL DEFAULT 0,
						success_count INTEGER NOT NULL DEFAULT 0,
						fail_count INTEGER NOT NULL DEFAULT 0,
						cache_hit_count INTEGER NOT NULL DEFAULT 0,
						prompt_tokens INTEGER NOT NULL DEFAULT 0,
						completion_tokens INTEGER NOT NULL DEFAULT 0,
						total_tokens INTEGER NOT NULL DEFAULT 0,
						estimated_count INTEGER NOT NULL DEFAULT 0,
						latency_ms_sum INTEGER NOT NULL DEFAULT 0,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_usage_daily_key ON ai_usage_daily(user_id, day, action, provider, model)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_ai_usage_daily_day ON ai_usage_daily(day, action)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_ai_usage_daily_model ON ai_usage_daily(day, provider, model)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		for (const sql of [
			`ALTER TABLE setting ADD COLUMN ai_provider TEXT NOT NULL DEFAULT 'workers_ai'`,
			`ALTER TABLE setting ADD COLUMN ai_base_url TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE setting ADD COLUMN ai_api_key TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE setting ADD COLUMN ai_fast_model TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE setting ADD COLUMN ai_smart_model TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE setting ADD COLUMN ai_inbound_switch INTEGER NOT NULL DEFAULT 1`,
			`ALTER TABLE setting ADD COLUMN ai_exclude_domains TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE setting ADD COLUMN ai_inbound_daily_limit INTEGER NOT NULL DEFAULT 300`,
			`ALTER TABLE role ADD COLUMN ai_daily_limit INTEGER NOT NULL DEFAULT 50`,
			`ALTER TABLE role ADD COLUMN ai_inbound_limit INTEGER NOT NULL DEFAULT 200`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}

		try {
			await c.env.db.prepare(`
				INSERT OR IGNORE INTO perm (perm_id, name, perm_key, pid, type, sort) VALUES
				(37, 'AI 助手', NULL, 0, 1, 7),
				(38, 'AI 使用', 'ai:use', 37, 2, 0)
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		// 默认身份先拿到 ai:use，否则升级后普通用户会被 403 挡住。
		try {
			await c.env.db.prepare(`
				INSERT INTO role_perm (role_id, perm_id)
				SELECT r.role_id, 38 FROM role AS r
				WHERE r.is_default = 1
				  AND NOT EXISTS (
					SELECT 1 FROM role_perm AS rp WHERE rp.role_id = r.role_id AND rp.perm_id = 38
				  )
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.6：星标先清重再加唯一约束，避免并发收藏把同一封邮件在收件箱里显示两次
	async v4_6DB(c) {
		try {
			await c.env.db.prepare(
				`DELETE FROM star WHERE star_id NOT IN (SELECT MIN(star_id) FROM star GROUP BY user_id, email_id)`
			).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.prepare(
				`CREATE UNIQUE INDEX IF NOT EXISTS idx_star_user_email_unique ON star(user_id, email_id)`
			).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.3：归档 / 标签 / 文件夹 / 签名 / 回收站保留时间
	async v4_3DB(c) {
		for (const sql of [
			`ALTER TABLE email ADD COLUMN archived INTEGER NOT NULL DEFAULT 0`,
			`ALTER TABLE email ADD COLUMN delete_time TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE user ADD COLUMN signature TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE account ADD COLUMN signature TEXT NOT NULL DEFAULT ''`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS label (
						label_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL DEFAULT 0,
						name TEXT NOT NULL DEFAULT '',
						type INTEGER NOT NULL DEFAULT 0,
						color TEXT NOT NULL DEFAULT '',
						sort INTEGER NOT NULL DEFAULT 0,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS email_label (
						id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL DEFAULT 0,
						email_id INTEGER NOT NULL DEFAULT 0,
						label_id INTEGER NOT NULL DEFAULT 0,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_email_label_unique ON email_label(email_id, label_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_label_user ON email_label(user_id, label_id, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_label_user ON label(user_id, type, sort)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_archived ON email(user_id, is_del, archived, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_delete_time ON email(is_del, delete_time)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.2：发件箱（定时发送 / 失败重试）
	async v4_2DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS outbox (
						outbox_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						account_id INTEGER NOT NULL DEFAULT 0,
						status TEXT NOT NULL DEFAULT 'pending',
						subject TEXT NOT NULL DEFAULT '',
						recipient TEXT NOT NULL DEFAULT '[]',
						scheduled_at DATETIME NOT NULL,
						next_attempt_at DATETIME NOT NULL,
						attempts INTEGER NOT NULL DEFAULT 0,
						max_attempts INTEGER NOT NULL DEFAULT 3,
						payload TEXT NOT NULL DEFAULT '{}',
						result TEXT NOT NULL DEFAULT '',
						last_error TEXT NOT NULL DEFAULT '',
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox(status, next_attempt_at, outbox_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_outbox_user ON outbox(user_id, create_time)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.1：原始 MIME 存储（可选，按 raw_email_days 保留）
	async v4_1DB(c) {
		for (const sql of [
			`ALTER TABLE email ADD COLUMN raw_key TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE email ADD COLUMN raw_size INTEGER NOT NULL DEFAULT 0`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}

		try {
			await c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_raw ON email(create_time) WHERE raw_key <> ''`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 4.0：用户收信规则
	async v4_0DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS mail_rule (
						rule_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						name TEXT NOT NULL DEFAULT '',
						enabled INTEGER NOT NULL DEFAULT 1,
						match_type TEXT NOT NULL DEFAULT 'all',
						conditions TEXT NOT NULL DEFAULT '[]',
						actions TEXT NOT NULL DEFAULT '[]',
						stop INTEGER NOT NULL DEFAULT 0,
						sort INTEGER NOT NULL DEFAULT 0,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_mail_rule_user_sort ON mail_rule(user_id, enabled, sort, rule_id)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 3.9：服务端草稿
	async v3_9DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS draft (
						draft_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						client_id TEXT NOT NULL DEFAULT '',
						account_id INTEGER NOT NULL DEFAULT 0,
						receive_email TEXT NOT NULL DEFAULT '[]',
						cc_email TEXT NOT NULL DEFAULT '[]',
						bcc_email TEXT NOT NULL DEFAULT '[]',
						subject TEXT NOT NULL DEFAULT '',
						content TEXT NOT NULL DEFAULT '',
						text TEXT NOT NULL DEFAULT '',
						many_type TEXT NOT NULL DEFAULT 'together',
						send_type TEXT NOT NULL DEFAULT '',
						reply_email_id INTEGER NOT NULL DEFAULT 0,
						attachments TEXT NOT NULL DEFAULT '[]',
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_draft_user_update ON draft(user_id, update_time)`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_draft_user_client ON draft(user_id, client_id) WHERE client_id <> ''`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 3.8：邮件头 + 会话线程键 + 通讯录
	async v3_8DB(c) {
		for (const sql of [
			`ALTER TABLE email ADD COLUMN thread_key TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE email ADD COLUMN headers TEXT NOT NULL DEFAULT ''`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}

		try {
			await c.env.db.prepare(`
				UPDATE email
				SET thread_key = COALESCE(
					NULLIF(lower(trim(replace(replace(message_id, '<', ''), '>', ''))), ''),
					'legacy-' || email_id
				)
				WHERE thread_key IS NULL OR thread_key = ''
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS contact (
						contact_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						user_id INTEGER NOT NULL,
						email TEXT NOT NULL,
						name TEXT NOT NULL DEFAULT '',
						remark TEXT NOT NULL DEFAULT '',
						group_name TEXT NOT NULL DEFAULT '',
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_user_email ON contact(user_id, email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_contact_user_update ON contact(user_id, update_time)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_thread ON email(user_id, thread_key, email_id)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	// 3.7：移除 LinuxDo OAuth 登录，清理遗留的配置列
	async v3_7DB(c) {
		for (const sql of [
			`ALTER TABLE setting DROP COLUMN linuxdo_client_id`,
			`ALTER TABLE setting DROP COLUMN linuxdo_client_secret`,
			`ALTER TABLE setting DROP COLUMN linuxdo_switch`
		]) {
			try {
				await c.env.db.prepare(sql).run();
			} catch (e) {
				console.warn(`sql skip:${e.message}`);
			}
		}
	},

	async v3_5DB(c) {
		await c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_user_create_time ON email(user_id, create_time)`).run();
	},

	async v3_4DB(c) {
		try {
			await c.env.db.prepare(`ALTER TABLE email ADD COLUMN sender_email TEXT NOT NULL DEFAULT '';`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	async v3_3DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN auto_clean_days INTEGER NOT NULL DEFAULT 0;`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN auto_clean_exclude TEXT NOT NULL DEFAULT '';`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_create_time ON email(create_time)`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN webhook_url TEXT NOT NULL DEFAULT '';`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN webhook_status INTEGER NOT NULL DEFAULT 1;`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN webhook_retry INTEGER NOT NULL DEFAULT 0;`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN webhook_secret TEXT NOT NULL DEFAULT '';`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	async v3_2DB(c) {
		try {
			await c.env.db.batch([
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN github_client_id TEXT NOT NULL DEFAULT '';`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN github_client_secret TEXT NOT NULL DEFAULT '';`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN google_client_id TEXT NOT NULL DEFAULT '';`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN google_client_secret TEXT NOT NULL DEFAULT '';`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN github_switch INTEGER NOT NULL DEFAULT 1;`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN google_switch INTEGER NOT NULL DEFAULT 1;`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_list_user ON email(user_id, type, is_del, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_list_account ON email(user_id, account_id, type, is_del, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_star_user_email ON star(user_id, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_star_email_user ON star(email_id, user_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_name_nocase ON email(name COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_subject_nocase ON email(subject COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_user_email_nocase ON user(email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_to_email_nocase ON email(to_email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_send_email_nocase ON email(send_email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_noone_id ON email(email_id) WHERE status = 7`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_type_id ON email(type, email_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_account_user_del_sort ON account(user_id, is_del, sort, account_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_saving_account ON email(account_id) WHERE status = 6`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_type_name ON email(type, name)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_type_create_time ON email(type, create_time)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_user_create_time ON user(create_time)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_user_type ON user(type)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_attachments_email_type ON attachments(email_id, type)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_role_perm_role ON role_perm(role_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_oauth_user_id ON oauth(oauth_user_id)`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_user_id ON oauth(user_id)`)
			]);
		} catch (e) {
			console.warn(`跳过索引：${e.message}`);
		}
	},

	async v3_1DB(c) {
		try {
			await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN sync_delete INTEGER NOT NULL DEFAULT 0;`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},


	async v3_0DB(c) {
		try {
			await c.env.db.batch([
				await c.env.db.prepare(`ALTER TABLE email ADD COLUMN code TEXT NOT NULL DEFAULT '';`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN ai_code INTEGER NOT NULL DEFAULT 1;`),
				await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN ai_code_filter TEXT NOT NULL DEFAULT '';`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN black_subject TEXT NOT NULL DEFAULT '';`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN black_content TEXT NOT NULL DEFAULT '';`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN black_from TEXT NOT NULL DEFAULT '';`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

	},

	async v2_8DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE account ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	async v2_7DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting RENAME COLUMN auto_refresh_time TO auto_refresh;`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	async v2_6DB(c) {
		try {
			await c.env.db.prepare(`ALTER TABLE account ADD COLUMN all_receive INTEGER NOT NULL DEFAULT 0;`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},

	async v2_5DB(c) {

		try {
			await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN email_prefix_filter text NOT NULL DEFAULT '';`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE email ADD COLUMN unread INTEGER NOT NULL DEFAULT 0;`),
				c.env.db.prepare(`UPDATE email SET unread = 1;`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

	},

	async v2_4DB(c) {
		try {
			await c.env.db.prepare(`
				CREATE TABLE IF NOT EXISTS oauth (
					oauth_id INTEGER PRIMARY KEY AUTOINCREMENT,
					oauth_user_id TEXT,
					username TEXT,
					name TEXT,
					avatar TEXT,
					active INTEGER,
					trust_level INTEGER,
					silenced INTEGER,
					create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
					platform INTEGER NOT NULL DEFAULT 0,
					user_id INTEGER NOT NULL DEFAULT 0
				)
			`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN min_email_prefix INTEGER NOT NULL DEFAULT 1;`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

	},

	async v2_3DB(c) {
		try {
			await c.env.db.batch([
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN force_path_style	INTEGER NOT NULL DEFAULT 1;`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN custom_domain TEXT NOT NULL DEFAULT '';`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN tg_msg_to TEXT NOT NULL DEFAULT 'show';`),
				c.env.db.prepare(`ALTER TABLE setting ADD COLUMN tg_msg_from TEXT NOT NULL DEFAULT 'only-name';`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

		try {
			await c.env.db.prepare(`ALTER TABLE setting ADD COLUMN tg_msg_text TEXT NOT NULL DEFAULT 'show';`).run();
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}

	},

	// 2.0 及之前：最终表结构一次 batch 建好，不再逐步 ALTER
	async intDB(c) {
		const noticeContent = 'This project is for learning and communication only. Illegal use is prohibited.<br>Please comply with local laws. The author assumes no legal liability.' +
			'<br><br>' +
			'本项目仅供学习交流，禁止用于违法业务。<br>请遵守当地法规，作者不承担任何法律责任。';

		try {
			await c.env.db.batch([
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS email (
						email_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
						send_email TEXT,
						name TEXT,
						account_id INTEGER NOT NULL,
						user_id INTEGER NOT NULL,
						subject TEXT,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						is_del INTEGER DEFAULT 0 NOT NULL,
						type INTEGER NOT NULL DEFAULT 0,
						status INTEGER NOT NULL DEFAULT 0,
						resend_email_id TEXT,
						message TEXT,
						recipient TEXT NOT NULL DEFAULT '[]',
						cc TEXT NOT NULL DEFAULT '[]',
						bcc TEXT NOT NULL DEFAULT '[]',
						message_id TEXT NOT NULL DEFAULT '',
						in_reply_to TEXT NOT NULL DEFAULT '',
						relation TEXT NOT NULL DEFAULT '',
						to_email TEXT NOT NULL DEFAULT '',
						to_name TEXT NOT NULL DEFAULT '',
						content TEXT,
						text TEXT
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS star (
						star_id INTEGER PRIMARY KEY AUTOINCREMENT,
						user_id INTEGER NOT NULL,
						email_id INTEGER NOT NULL,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS attachments (
						att_id INTEGER PRIMARY KEY AUTOINCREMENT,
						user_id INTEGER NOT NULL,
						email_id INTEGER NOT NULL,
						account_id INTEGER NOT NULL,
						key TEXT NOT NULL,
						filename TEXT,
						mime_type TEXT,
						size INTEGER,
						disposition TEXT,
						related TEXT,
						content_id TEXT,
						encoding TEXT,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
						status INTEGER NOT NULL DEFAULT 0,
						type INTEGER NOT NULL DEFAULT 0
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS user (
						user_id INTEGER PRIMARY KEY AUTOINCREMENT,
						email TEXT NOT NULL,
						type INTEGER DEFAULT 1 NOT NULL,
						password TEXT NOT NULL,
						salt TEXT NOT NULL,
						status INTEGER DEFAULT 0 NOT NULL,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
						active_time DATETIME,
						is_del INTEGER DEFAULT 0 NOT NULL,
						create_ip TEXT,
						active_ip TEXT,
						os TEXT,
						browser TEXT,
						device TEXT,
						sort INTEGER NOT NULL DEFAULT 0,
						send_count INTEGER NOT NULL DEFAULT 0,
						reg_key_id INTEGER NOT NULL DEFAULT 0
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS account (
						account_id INTEGER PRIMARY KEY AUTOINCREMENT,
						email TEXT NOT NULL,
						name TEXT NOT NULL DEFAULT '',
						status INTEGER DEFAULT 0 NOT NULL,
						latest_email_time DATETIME,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
						user_id INTEGER NOT NULL,
						is_del INTEGER DEFAULT 0 NOT NULL
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS setting (
						register INTEGER NOT NULL DEFAULT 0,
						receive INTEGER NOT NULL DEFAULT 0,
						add_email INTEGER NOT NULL DEFAULT 0,
						many_email INTEGER NOT NULL DEFAULT 0,
						title TEXT NOT NULL DEFAULT '',
						auto_refresh INTEGER NOT NULL DEFAULT 2,
						register_verify INTEGER NOT NULL DEFAULT 1,
						add_email_verify INTEGER NOT NULL DEFAULT 1,
						resend_tokens TEXT NOT NULL DEFAULT '{}',
						send INTEGER NOT NULL DEFAULT 0,
						r2_domain TEXT,
						site_key TEXT,
						secret_key TEXT,
						background TEXT,
						login_opacity INTEGER NOT NULL DEFAULT 0.90,
						tg_bot_token TEXT NOT NULL DEFAULT '',
						tg_chat_id TEXT NOT NULL DEFAULT '',
						tg_bot_status INTEGER NOT NULL DEFAULT 1,
						forward_email TEXT NOT NULL DEFAULT '',
						forward_status INTEGER NOT NULL DEFAULT 1,
						rule_email TEXT NOT NULL DEFAULT '',
						rule_type INTEGER NOT NULL DEFAULT 0,
						reg_key INTEGER NOT NULL DEFAULT 1,
						reg_verify_count INTEGER NOT NULL DEFAULT 1,
						add_verify_count INTEGER NOT NULL DEFAULT 1,
						notice_title TEXT NOT NULL DEFAULT 'Cloud Mail',
						notice_content TEXT NOT NULL DEFAULT '',
						notice_type TEXT NOT NULL DEFAULT 'none',
						notice_duration INTEGER NOT NULL DEFAULT 0,
						notice_offset INTEGER NOT NULL DEFAULT 0,
						notice_position TEXT NOT NULL DEFAULT 'top-right',
						notice_width INTEGER NOT NULL DEFAULT 340,
						notice INTEGER NOT NULL DEFAULT 0,
						no_recipient INTEGER NOT NULL DEFAULT 1,
						login_domain INTEGER NOT NULL DEFAULT 0,
						bucket TEXT NOT NULL DEFAULT '',
						region TEXT NOT NULL DEFAULT '',
						endpoint TEXT NOT NULL DEFAULT '',
						s3_access_key TEXT NOT NULL DEFAULT '',
						s3_secret_key TEXT NOT NULL DEFAULT ''
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS perm (
						perm_id INTEGER PRIMARY KEY AUTOINCREMENT,
						name TEXT NOT NULL,
						perm_key TEXT,
						pid INTEGER NOT NULL DEFAULT 0,
						type INTEGER NOT NULL DEFAULT 2,
						sort INTEGER
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS role (
						role_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
						name TEXT NOT NULL,
						key TEXT,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
						sort INTEGER DEFAULT 0,
						description TEXT,
						user_id INTEGER,
						is_default INTEGER DEFAULT 0,
						send_count INTEGER,
						send_type TEXT NOT NULL DEFAULT 'count',
						account_count INTEGER,
						avail_domain TEXT NOT NULL DEFAULT '',
						ban_email TEXT NOT NULL DEFAULT '',
						ban_email_type INTEGER NOT NULL DEFAULT 0
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS role_perm (
						id INTEGER PRIMARY KEY AUTOINCREMENT,
						role_id INTEGER,
						perm_id INTEGER
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS reg_key (
						rege_key_id INTEGER PRIMARY KEY AUTOINCREMENT,
						code TEXT NOT NULL COLLATE NOCASE DEFAULT '',
						count INTEGER NOT NULL DEFAULT 0,
						role_id INTEGER NOT NULL DEFAULT 0,
						user_id INTEGER NOT NULL DEFAULT 0,
						expire_time DATETIME,
						create_time DATETIME DEFAULT CURRENT_TIMESTAMP
					)
				`),
				c.env.db.prepare(`
					CREATE TABLE IF NOT EXISTS verify_record (
						vr_id INTEGER PRIMARY KEY AUTOINCREMENT,
						ip TEXT NOT NULL DEFAULT '',
						count INTEGER NOT NULL DEFAULT 1,
						type INTEGER NOT NULL DEFAULT 0,
						update_time DATETIME DEFAULT CURRENT_TIMESTAMP
					)
				`),
				c.env.db.prepare(`CREATE INDEX IF NOT EXISTS idx_email_user_id_account_id ON email(user_id, account_id)`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_account_email_nocase ON account (email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email_nocase ON user (email COLLATE NOCASE)`),
				c.env.db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_setting_code ON reg_key(code COLLATE NOCASE)`),
				c.env.db.prepare(`
					INSERT INTO setting (
						register, receive, add_email, many_email, title, auto_refresh, register_verify, add_email_verify,
						resend_tokens, send, login_opacity,
						tg_bot_token, tg_chat_id, tg_bot_status, forward_email, forward_status, rule_email, rule_type,
						reg_key, reg_verify_count, add_verify_count,
						notice_title, notice_content, notice_type, notice_duration, notice_offset, notice_position, notice_width, notice, no_recipient,
						login_domain, bucket, region, endpoint, s3_access_key, s3_secret_key
					)
					SELECT 0, 0, 0, 0, 'Cloud Mail', 2, 1, 1,
						'{}', 0, 0.90,
						'', '', 1, '', 1, '', 0,
						1, 1, 1,
						'Cloud Mail', ?, 'none', 0, 0, 'top-right', 340, 0, 1,
						0, '', '', '', '', ''
					WHERE NOT EXISTS (SELECT 1 FROM setting)
				`).bind(noticeContent),
				c.env.db.prepare(`
					INSERT OR IGNORE INTO perm (perm_id, name, perm_key, pid, type, sort) VALUES
					(1, '邮件', NULL, 0, 0, 0),
					(2, '邮件删除', 'email:delete', 1, 2, 1),
					(3, '邮件发送', 'email:send', 1, 2, 0),
					(4, '个人设置', '', 0, 1, 2),
					(5, '用户注销', 'my:delete', 4, 2, 0),
					(6, '用户信息', NULL, 0, 1, 3),
					(7, '用户查看', 'user:query', 6, 2, 0),
					(8, '密码修改', 'user:set-pwd', 6, 2, 2),
					(9, '状态修改', 'user:set-status', 6, 2, 3),
					(10, '权限修改', 'user:set-type', 6, 2, 4),
					(11, '用户删除', 'user:delete', 6, 2, 7),
					(13, '权限控制', '', 0, 1, 5),
					(14, '身份查看', 'role:query', 13, 2, 0),
					(15, '身份修改', 'role:set', 13, 2, 1),
					(16, '身份删除', 'role:delete', 13, 2, 2),
					(17, '系统设置', '', 0, 1, 6),
					(18, '设置查看', 'setting:query', 17, 2, 0),
					(19, '设置修改', 'setting:set', 17, 2, 1),
					(21, '邮箱侧栏', '', 0, 0, 1),
					(22, '邮箱查看', 'account:query', 21, 2, 0),
					(23, '邮箱添加', 'account:add', 21, 2, 1),
					(24, '邮箱删除', 'account:delete', 21, 2, 2),
					(25, '用户添加', 'user:add', 6, 2, 1),
					(26, '发件重置', 'user:reset-send', 6, 2, 6),
					(27, '邮件列表', '', 0, 1, 4),
					(28, '邮件查看', 'all-email:query', 27, 2, 0),
					(29, '邮件删除', 'all-email:delete', 27, 2, 0),
					(30, '身份添加', 'role:add', 13, 2, -1),
					(31, '分析页', NULL, 0, 1, 2.1),
					(32, '数据查看', 'analysis:query', 31, 2, 1),
					(33, '注册密钥', NULL, 0, 1, 5.1),
					(34, '密钥查看', 'reg-key:query', 33, 2, 0),
					(35, '密钥添加', 'reg-key:add', 33, 2, 1),
					(36, '密钥删除', 'reg-key:delete', 33, 2, 2)
				`),
				// 先写入默认权限，再创建首个角色。两条语句共用同一个批次。
				c.env.db.prepare(`
					WITH default_permissions(id, perm_id) AS (
						VALUES (100, 2), (101, 21), (102, 22), (103, 23), (104, 24),
						       (105, 4), (106, 5), (107, 1), (108, 3)
					)
					INSERT INTO role_perm (id, role_id, perm_id)
					SELECT id, 1, perm_id FROM default_permissions
					WHERE NOT EXISTS (SELECT 1 FROM role)
					  AND NOT EXISTS (SELECT 1 FROM role_perm)
				`),
				c.env.db.prepare(`
					INSERT INTO role (
						role_id, name, key, create_time, sort, description, user_id, is_default, send_count, send_type, account_count, avail_domain, ban_email, ban_email_type
					)
					SELECT 1, '普通用户', NULL, '0000-00-00 00:00:00', 0, '只有普通使用权限', 0, 1, NULL, 'ban', 10, '', '', 0
					WHERE NOT EXISTS (SELECT 1 FROM role)
				`)
			]);
		} catch (e) {
			console.warn(`sql skip:${e.message}`);
		}
	},
};
export { dbInit };
