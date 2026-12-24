'use strict';
'require form';
'require view';
'require uci';
'require ui';
'require poll';
'require tools.nikki-override as nikki';

function ensureFallbackStyles() {
	if (document.getElementById('nk-override-fallback-css')) return;
	const style = document.createElement('style');
	style.id = 'nk-override-fallback-css';
	style.textContent = [
		':where(.nk-status-bar){display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 14px;border-radius:10px;border:1px solid rgba(128,128,128,.2);margin-bottom:12px}',
		':where(.nk-status-badge){display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:14px;padding:4px 12px;border-radius:99px}',
		':where(.nk-status-badge.ok){background:rgba(34,197,94,.14);color:#15803d}',
		':where(.nk-status-badge.bad){background:rgba(239,68,68,.14);color:#b91c1c}',
		':where(.nk-status-badge.busy){background:rgba(245,158,11,.14);color:#b45309}',
		':where(.nk-status-meta){font-size:12.5px;opacity:.75;margin-left:auto;display:flex;flex-wrap:wrap;gap:12px}',
		':where(.nk-live-log){font-family:monospace;font-size:12px;background:rgba(128,128,128,.08);border:1px solid rgba(128,128,128,.2);border-radius:8px;padding:8px 12px;margin:0 0 12px;white-space:pre-wrap;word-break:break-all;max-height:110px;overflow-y:auto;line-height:1.5}',
		':where(.nk-btn-row){display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}',
		':where(.nk-btn-help){font-size:12px;opacity:.75;line-height:1.65;margin:4px 0 0}',
		':where(.td-dm-grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:0 0 14px}',
		':where(.td-dm-kv){background:rgba(128,128,128,.08);border-radius:10px;padding:10px 12px}',
		':where(.td-dm-kv dt){font-size:11.5px;opacity:.7}',
		':where(.td-dm-kv dd){font-size:13.5px;font-weight:500;margin:2px 0 0;overflow-wrap:anywhere}',
		':where(.td-dm-note){font-size:12px;opacity:.75;margin:6px 0 0}'
	].join('\n');
	document.head.appendChild(style);
}

function tailLinesReversed(text, maxLines) {
	if (!text) return '';
	const lines = String(text).replace(/\r\n/g, '\n').split('\n').filter(l => l.trim() !== '');
	return lines.slice(-(maxLines || 5)).reverse().join('\n');
}

return view.extend({
	load: function () {
		return Promise.all([
			uci.load('nikki'),
			nikki.version(),
			nikki.rcInfo(),
			nikki.listProfiles(),
			nikki.getAppLog()
		]);
	},

	render: function (data) {
		ensureFallbackStyles();

		const subscriptions = uci.sections('nikki', 'subscription');
		let appVersion = data[1]?.app ?? '';
		let coreVersion = data[1]?.core ?? '';
		const rcInfo = data[2] || {};
		const profiles = data[3] || [];
		const initLog = data[4] || '';

		let running = !!rcInfo.running;
		let bootEnabled = !!rcInfo.enabled;
		let busyAction = null;

		const badgeEl = E('span', { class: 'nk-status-badge ' + (running ? 'ok' : 'bad') }, []);
		const coreVerEl = E('span', {}, 'Mihomo 核心：' + (coreVersion || '—'));
		const logEl = E('div', { class: 'nk-live-log' }, tailLinesReversed(initLog, 4) || '暂无最近运行日志');

		const btnStart = E('button', { type: 'button', class: 'btn primary' }, '启动服务');
		const btnStop = E('button', { type: 'button', class: 'btn danger' }, '停止服务');
		const btnReload = E('button', { type: 'button', class: 'btn', title: '重新合并配置并刷新劫持规则（配置未变时不强杀核心进程）' }, '重载服务');
		const btnRestart = E('button', { type: 'button', class: 'btn', title: '彻底停止核心与透明代理规则后重新完整启动' }, '重启服务');
		const btnUpdateUI = E('button', { type: 'button', class: 'btn', title: '仅在线更新 Web 控制台界面（Zashboard），不影响代理服务' }, '更新面板');
		const btnOpenUI = E('button', { type: 'button', class: 'btn success', title: '新标签页打开 Zashboard 控制面板' }, '打开面板 ↗');
		const btnUpdateCore = E('button', { type: 'button', class: 'btn', title: '从 Ausar-R/mihomo-upx 在线检查并更新 UPX 压缩版 ARM64 Mihomo 核心（低内存/低闪存安全替换）' }, '更新核心');
		const btnUploadCore = E('button', { type: 'button', class: 'btn', title: '手动上传本地 UPX 压缩后的 ARM64 Mihomo 核心文件（或 .gz 包）进行安全替换，失败自动回滚' }, '上传核心…');

		function syncUI() {
			if (busyAction) {
				badgeEl.className = 'nk-status-badge busy spinning';
				badgeEl.textContent = busyAction;
			} else if (running) {
				badgeEl.className = 'nk-status-badge ok';
				badgeEl.innerHTML = '<span class="td-dot live"></span>核心运行中';
			} else {
				badgeEl.className = 'nk-status-badge bad';
				badgeEl.innerHTML = '<span class="td-dot"></span>服务已停止';
			}
			const isBusy = !!busyAction;
			btnStart.disabled = isBusy || running;
			btnStop.disabled = isBusy || !running;
			btnReload.disabled = isBusy || !running;
			btnRestart.disabled = isBusy;
			btnUpdateUI.disabled = isBusy || !running;
			btnOpenUI.disabled = isBusy || !running;
			btnUpdateCore.disabled = isBusy;
			btnUploadCore.disabled = isBusy;
		}

		function refreshLogAndStatus() {
			return Promise.all([
				L.resolveDefault(nikki.rcInfo(), {}),
				L.resolveDefault(nikki.getAppLog(), '')
			]).then(([rc, log]) => {
				if (rc && typeof rc.running === 'boolean') running = rc.running;
				if (rc && typeof rc.enabled === 'boolean') bootEnabled = rc.enabled;
				const latest = tailLinesReversed(log, 4);
				if (latest) logEl.textContent = latest;
				syncUI();
			});
		}

		function runAction(label, fn, expectRunning) {
			if (busyAction) return;
			busyAction = label;
			syncUI();
			let fastTimer = setInterval(() => {
				L.resolveDefault(nikki.getAppLog(), '').then(log => {
					const latest = tailLinesReversed(log, 5);
					if (latest) logEl.textContent = latest;
				});
			}, 600);

			Promise.resolve()
				.then(fn)
				.then(() => new Promise(res => setTimeout(res, 900)))
				.then(() => {
					let attempts = 0;
					const waitSettle = () => refreshLogAndStatus().then(() => {
						attempts++;
						if (expectRunning != null && running !== expectRunning && attempts < 8) {
							return new Promise(r => setTimeout(r, 700)).then(waitSettle);
						}
					});
					return waitSettle();
				})
				.then(() => {
					ui.addNotification(null, E('p', {}, label.replace(/…$/, '') + '已完成'), 'info');
				})
				.catch(err => {
					ui.addNotification(null, E('p', {}, label.replace(/…$/, '') + '失败：' + (err?.message || err || '未知错误')), 'error');
				})
				.finally(() => {
					clearInterval(fastTimer);
					busyAction = null;
					refreshLogAndStatus();
				});
		}

		btnStart.addEventListener('click', () => {
			runAction('正在启动 Nikki 服务…', () => {
				if (uci.get('nikki', 'config', 'enabled') !== '1') {
					uci.set('nikki', 'config', 'enabled', '1');
					return nikki.ensureEnabled().then(() => nikki.start());
				}
				return nikki.start();
			}, true);
		});

		btnStop.addEventListener('click', () => {
			runAction('正在停止 Nikki 服务并清理劫持规则…', () => nikki.stop(), false);
		});

		btnReload.addEventListener('click', () => {
			runAction('正在重载配置与代理规则…', () => nikki.reload(), true);
		});

		btnRestart.addEventListener('click', () => {
			runAction('正在重启 Nikki 服务…', () => {
				if (uci.get('nikki', 'config', 'enabled') !== '1') {
					uci.set('nikki', 'config', 'enabled', '1');
					return nikki.ensureEnabled().then(() => nikki.restart());
				}
				return nikki.restart();
			}, true);
		});

		btnOpenUI.addEventListener('click', () => {
			nikki.openDashboard().catch(err => {
				ui.addNotification(null, E('p', {}, '打开面板失败：' + (err?.message || err)), 'error');
			});
		});

		btnUpdateUI.addEventListener('click', () => {
			runAction('正在在线更新 Web 面板…', () => nikki.updateDashboard(), null);
		});

		function showCoreConfirmModal(res, sourceLabel) {
			if (!res || !res.ok) {
				ui.showModal('核心校验未通过', [
					E('p', {}, (res && res.error) || '未知校验错误'),
					E('p', { class: 'td-dm-note' }, '提示：手动上传时请先在电脑下载 MetaCubeX/mihomo 的 linux-arm64 版本并执行 upx --best --lzma 压缩后再上传。'),
					E('div', { class: 'right' }, [
						E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭')
					])
				]);
				return;
			}

			const rows = E('dl', { class: 'td-dm-grid' }, [
				E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '当前版本'), E('dd', {}, `${res.current_version} (${res.current_size_mb} MB)`) ]),
				E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '待安装版本'), E('dd', {}, `${res.new_version} (${res.new_size_mb} MB)`) ]),
				E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '来源与压缩'), E('dd', {}, (sourceLabel ? sourceLabel + ' · ' : '') + (res.is_upx ? '已 UPX 压缩' : `未压缩 (~${res.est_flash_mb} MB)`)) ]),
				E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '闪存空间'), E('dd', {}, `当前剩余 ${res.overlay_avail_mb} MB · 上限 ${res.max_core_mb} MB`) ])
			]);

			const body = [
				rows,
				E('p', { style: 'font-family:var(--mono);font-size:12px;color:var(--ink-3);word-break:break-all' }, 'SHA256: ' + (res.sha256 || '—'))
			];

			if (!res.fits) {
				body.push(E('div', { class: 'alert-message error' }, [
					E('p', {}, res.warning || '文件体积超过闪存可替换上限，请先 UPX 压缩后再上传。'),
					E('p', { style: 'font-family:var(--mono);font-size:12px;margin-top:6px' }, 'upx --best --lzma mihomo-linux-arm64')
				]));
			} else {
				body.push(E('p', { class: 'td-dm-note' }, `替换后预计 /overlay 剩余约 ${res.est_after_mb} MB。替换过程会短暂重启 Nikki（约 3 秒），并在停止旧核心后执行新核心自检；若写入或校验失败将自动回滚至旧核心。`));
			}

			const btnCancel = E('button', {
				type: 'button',
				class: 'btn',
				click: () => {
					ui.hideModal();
					nikki.cancelCore().catch(() => {});
				}
			}, '取消');

			const btnConfirm = E('button', {
				type: 'button',
				class: 'btn primary',
				disabled: res.fits ? null : '',
				click: () => {
					ui.showModal('正在替换 Mihomo 核心', [
						E('p', { class: 'spinning' }, `正在停止服务、写入 ${res.new_version} 并验证启动，请勿刷新页面…`)
					]);
					busyAction = '正在替换 Mihomo 核心…';
					syncUI();
					nikki.applyCore().then(r => {
						ui.hideModal();
						if (!r || !r.ok) {
							ui.addNotification(null, E('p', {}, '替换核心失败：' + ((r && r.error) || '未知错误')), 'error');
						} else {
							coreVersion = r.version || res.new_version;
							coreVerEl.textContent = 'Mihomo 核心：' + coreVersion;
							ui.addNotification(null, E('p', {}, `Mihomo 核心已更新至 ${coreVersion}（${r.size_mb} MB，闪存剩余 ${r.overlay_avail_mb} MB）`), 'info');
						}
					}).catch(err => {
						ui.hideModal();
						ui.addNotification(null, E('p', {}, '替换核心失败：' + (err?.message || err)), 'error');
					}).finally(() => {
						busyAction = null;
						setTimeout(() => refreshLogAndStatus(), 1000);
					});
				}
			}, '确认替换并重启');

			body.push(E('div', { class: 'button-row' }, [ btnCancel, btnConfirm ]));
			ui.showModal('确认替换 Mihomo 核心', body);
		}

		btnUpdateCore.addEventListener('click', () => {
			if (busyAction) return;
			ui.showModal('检查 Mihomo 核心更新', [
				E('p', { class: 'spinning' }, '正在从 Ausar-R/mihomo-upx 查询最新 UPX 压缩版…')
			]);
			nikki.checkCoreOnline().then(info => {
				if (!info || !info.ok) {
					ui.showModal('检查核心更新失败', [
						E('p', {}, (info && info.error) || '无法获取最新版本信息'),
						E('div', { class: 'right' }, [
							E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭')
						])
					]);
					return;
				}

				const rows = E('dl', { class: 'td-dm-grid' }, [
					E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '当前版本'), E('dd', {}, `${info.current_version} (${info.current_size_mb} MB)`) ]),
					E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '最新 UPX 版本'), E('dd', {}, `${info.latest_version} (${info.asset_size_mb} MB)`) ]),
					E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '更新源'), E('dd', {}, info.repo || 'Ausar-R/mihomo-upx') ]),
					E('div', { class: 'td-dm-kv' }, [ E('dt', {}, '闪存空间'), E('dd', {}, `剩余 ${info.overlay_avail_mb} MB · 上限 ${info.max_core_mb} MB`) ])
				]);

				const noteText = info.has_update
					? `发现新版本 ${info.latest_version}（流式下载解压到 /tmp 内存盘校验，不占闪存、不触发内存尖峰，确认后再安全替换）。`
					: `当前已是最新版本 ${info.current_version}，如需要仍可重新下载校验替换。`;

				const startDownload = () => {
					const statusP = E('p', { class: 'spinning' }, `正在流式下载 ${info.latest_version}（0 MB / ${info.asset_size_mb} MB）…`);
					let pollTimer = null;
					const stopPoll = () => { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } };

					const btnAbort = E('button', {
						type: 'button',
						class: 'btn',
						click: () => {
							stopPoll();
							ui.hideModal();
							nikki.cancelCore().catch(() => {});
						}
					}, '取消下载');

					ui.showModal('正在下载 Mihomo 核心', [
						statusP,
						E('div', { class: 'right' }, [ btnAbort ])
					]);

					nikki.fetchCoreOnline(info.download_url, info.latest_version).then(r => {
						if (!r || !r.ok) {
							ui.showModal('启动下载失败', [
								E('p', {}, (r && r.error) || '未知错误'),
								E('div', { class: 'right' }, [ E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭') ])
							]);
							return;
						}
						pollTimer = setInterval(() => {
							nikki.fetchCoreStatus().then(st => {
								if (!st || !st.ok) return;
								if (st.state === 'downloading') {
									statusP.textContent = `正在从 ${info.repo} 下载 ${info.latest_version}（已写入 ${st.downloaded_mb || '0.00'} MB / 约 ${info.asset_size_mb} MB）…`;
								} else if (st.state === 'inspecting') {
									statusP.textContent = st.message || '下载完成，正在校验…';
								} else if (st.state === 'ready') {
									stopPoll();
									showCoreConfirmModal(st.result, 'Ausar-R/mihomo-upx');
								} else if (st.state === 'error') {
									stopPoll();
									ui.showModal('在线更新失败', [
										E('p', {}, st.message || '下载或校验失败'),
										E('div', { class: 'right' }, [ E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭') ])
									]);
								}
							}).catch(() => {});
						}, 1000);
					}).catch(err => {
						stopPoll();
						ui.showModal('启动下载失败', [
							E('p', {}, err?.message || String(err)),
							E('div', { class: 'right' }, [ E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭') ])
						]);
					});
				};

				const btnClose = E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭');
				const btnGo = E('button', {
					type: 'button',
					class: info.has_update ? 'btn primary' : 'btn',
					click: startDownload
				}, info.has_update ? `下载并校验 ${info.latest_version}` : '重新下载并校验');

				ui.showModal('在线更新 Mihomo 核心', [
					rows,
					E('p', { class: 'td-dm-note' }, noteText),
					E('div', { class: 'button-row' }, [ btnClose, btnGo ])
				]);
			}).catch(err => {
				ui.showModal('检查核心更新失败', [
					E('p', {}, err?.message || String(err)),
					E('div', { class: 'right' }, [ E('button', { type: 'button', class: 'btn', click: ui.hideModal }, '关闭') ])
				]);
			});
		});

		btnUploadCore.addEventListener('click', () => {
			if (busyAction) return;
			ui.uploadFile('/tmp/mihomo-upload.bin')
				.then(() => {
					ui.showModal('校验上传的核心文件', [
						E('p', { class: 'spinning' }, '正在解压并校验 ARM64 架构、SHA256 与闪存空间余量（尚未影响当前代理）…')
					]);
					return nikki.inspectCore();
				})
				.then(res => showCoreConfirmModal(res, '手动上传'))
				.catch(err => {
					if (err && /cancel|abort/i.test(String(err.message || err))) return;
					ui.hideModal();
					ui.addNotification(null, E('p', {}, '上传核心失败：' + (err?.message || err)), 'error');
				});
		});

		syncUI();

		const controlCard = E('div', { class: 'cbi-section' }, [
			E('h3', {}, '运行状态与控制'),
			E('div', { class: 'nk-status-bar' }, [
				badgeEl,
				E('div', { class: 'nk-status-meta' }, [
					E('span', {}, '插件版本：' + (appVersion || '—')),
					coreVerEl
				])
			]),
			logEl,
			E('div', { class: 'nk-btn-row' }, [
				btnStart,
				btnStop,
				btnReload,
				btnRestart,
				btnUpdateUI,
				btnOpenUI,
				btnUpdateCore,
				btnUploadCore
			]),
			E('p', { class: 'nk-btn-help' }, [
				E('b', {}, '按钮区别：'),
				'「重载服务」重新合并配置并刷新劫持规则；',
				'「重启服务」彻底停止后重新完整启动；',
				'「更新面板」仅在线更新 Zashboard 界面；',
				'「更新核心」从 ',
				E('code', {}, 'Ausar-R/mihomo-upx'),
				' 在线拉取 UPX 压缩版 ARM64 核心到内存校验后安全替换；',
				'「上传核心」支持本地手动上传二进制或 .gz 替换（均带失败自动回滚）。'
			])
		]);

		poll.add(() => {
			if (busyAction) return;
			return refreshLogAndStatus();
		}, 3);

		let m, s, o;
		m = new form.Map('nikki', _('Nikki'), `${_('Transparent Proxy with Mihomo on OpenWrt.')} <a href="https://github.com/nikkinikki-org/OpenWrt-nikki/wiki" target="_blank">${_('How To Use')}</a>`);

		s = m.section(form.NamedSection, 'config', 'config', _('App Config'));
		o = s.option(form.Flag, 'enabled', _('Enable'), '控制服务是否允许运行（取消勾选并应用会停止代理并禁止开机拉起）');
		o.rmempty = false;
		o = s.option(form.Flag, '_boot_autostart', '开机自启', '开机后自动启动 Nikki（管理 /etc/rc.d/S99nikki；需同时保持上方“启用”勾选）');
		o.rmempty = false;
		o.cfgvalue = function () {
			return bootEnabled ? '1' : '0';
		};
		o.write = function (section_id, formvalue) {
			const target = (formvalue === '1');
			return (target ? nikki.enable() : nikki.disable()).then(() => {
				bootEnabled = target;
			});
		};
		o.remove = function () {
			return nikki.disable().then(() => {
				bootEnabled = false;
			});
		};
		o = s.option(form.ListValue, 'profile', _('Choose Profile'));
		o.optional = true;
		for (const profile of profiles) {
			o.value('file:' + profile.name, _('File:') + profile.name);
		}
		for (const subscription of subscriptions) {
			o.value('subscription:' + subscription['.name'], _('Subscription:') + subscription['.name']);
		}
		o = s.option(form.Value, 'start_delay', _('Start Delay'));
		o.datatype = 'uinteger';
		o.placeholder = _('Start Immidiately');
		o = s.option(form.Flag, 'scheduled_restart', _('Scheduled Restart'));
		o.rmempty = false;
		o = s.option(form.Value, 'scheduled_restart_cron', _('Scheduled Restart Cron'));
		o.retain = true;
		o.rmempty = false;
		o.depends('scheduled_restart', '1');
		o = s.option(form.Flag, 'test_profile', _('Test Profile'));
		o.rmempty = false;
		o = s.option(form.Flag, 'core_only', _('Core Only'));
		o.rmempty = false;

		s = m.section(form.NamedSection, 'procd', 'procd', _('procd Config'));
		s.tab('general', _('General Config'));
		o = s.taboption('general', form.Flag, 'fast_reload', _('Fast Reload'));
		o.rmempty = false;

		s.tab('rlimit', _('RLIMIT Config'));
		o = s.taboption('rlimit', form.Value, 'rlimit_nproc_soft', _('Number of Processes Soft Limit'));
		o.datatype = 'uinteger';
		o = s.taboption('rlimit', form.Value, 'rlimit_nproc_hard', _('Number of Processes Hard Limit'));
		o.datatype = 'uinteger';
		o = s.taboption('rlimit', form.Value, 'rlimit_address_space_soft', _('Address Space Size Soft Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_address_space_hard', _('Address Space Size Hard Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_data_soft', _('Heap Size Soft Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_data_hard', _('Heap Size Hard Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_stack_soft', _('Stack Size Soft Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_stack_hard', _('Stack Size Hard Limit'));
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('rlimit', form.Value, 'rlimit_nofile_soft', _('Number of Open Files Soft Limit'));
		o.datatype = 'uinteger';
		o = s.taboption('rlimit', form.Value, 'rlimit_nofile_hard', _('Number of Open Files Hard Limit'));
		o.datatype = 'uinteger';

		s.tab('environment_variable', _('Environment Variable Config'));
		o = s.taboption('environment_variable', form.Value, 'env_go_max_procs', 'GOMAXPROCS');
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('environment_variable', form.Value, 'env_go_mem_limit', 'GOMEMLIMIT');
		o.datatype = 'uinteger';
		o.placeholder = _('Unlimited');
		o = s.taboption('environment_variable', form.DynamicList, 'env_safe_paths', _('Safe Paths'));
		o.load = function (section_id) { return this.super('load', section_id)?.split(':'); };
		o.write = function (section_id, formvalue) { this.super('write', section_id, formvalue?.join(':')); };
		o = s.taboption('environment_variable', form.Flag, 'env_disable_loopback_detector', _('Disable Loopback Detector'));
		o.rmempty = false;
		o = s.taboption('environment_variable', form.Flag, 'env_disable_quic_go_gso', _('Disable GSO of quic-go'));
		o.rmempty = false;
		o = s.taboption('environment_variable', form.Flag, 'env_disable_quic_go_ecn', _('Disable ECN of quic-go'));
		o.rmempty = false;
		o = s.taboption('environment_variable', form.Flag, 'env_skip_system_ipv6_check', _('Skip System IPv6 Check'));
		o.rmempty = false;

		return m.render().then(node => {
			const firstSec = node.querySelector('.cbi-section');
			if (firstSec && firstSec.parentNode) {
				firstSec.parentNode.insertBefore(controlCard, firstSec);
			} else {
				node.prepend(controlCard);
			}
			return node;
		});
	}
});
