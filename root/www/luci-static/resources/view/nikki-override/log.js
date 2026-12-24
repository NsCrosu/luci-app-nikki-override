'use strict';
'require form';
'require view';
'require uci';
'require fs';
'require poll';
'require tools.nikki-override as nikki';

function reverseLog(text) {
	if (!text) return '';
	const lines = String(text).replace(/\r\n/g, '\n').split('\n');
	while (lines.length && lines[lines.length - 1] === '') lines.pop();
	return lines.reverse().join('\n');
}

return view.extend({
	load: function () {
		return Promise.all([uci.load('nikki'), nikki.getAppLog(), nikki.getCoreLog()]);
	},

	render: function (data) {
		const appLog = reverseLog(data[1]);
		const coreLog = reverseLog(data[2]);
		let m, s, o;

		m = new form.Map('nikki');
		s = m.section(form.NamedSection, 'log', 'log', _('Log'));

		function addLogTab(tabId, tabTitle, optName, initialText, fetchFn, clearFn) {
			s.tab(tabId, tabTitle);

			const logOpt = s.taboption(tabId, form.TextValue, optName);
			logOpt.rows = 24;
			logOpt.wrap = false;
			logOpt.readonly = true;
			logOpt.load = function () { return initialText; };
			logOpt.write = function () { return true; };

			poll.add(function () {
				return L.resolveDefault(fetchFn()).then(function (log) {
					const uiEl = logOpt.getUIElement('log');
					if (!uiEl) return;
					const rev = reverseLog(log);
					if (uiEl.getValue() !== rev) {
						const ta = uiEl.node && uiEl.node.querySelector('textarea');
						const prevTop = ta ? ta.scrollTop : 0;
						uiEl.setValue(rev);
						if (ta) ta.scrollTop = prevTop;
					}
				});
			}, 3);

			const actOpt = s.taboption(tabId, form.DummyValue, optName + '_actions');
			actOpt.cfgvalue = function () { return ''; };
			actOpt.renderWidget = function (section_id) {
				const btnTop = E('button', {
					type: 'button',
					class: 'btn',
					click: function () {
						const uiEl = logOpt.getUIElement(section_id);
						const ta = uiEl && uiEl.node && uiEl.node.querySelector('textarea');
						if (ta) ta.scrollTop = 0;
					}
				}, '回到顶部');
				const btnClear = E('button', {
					type: 'button',
					class: 'btn danger',
					click: function () {
						const uiEl = logOpt.getUIElement(section_id);
						uiEl && uiEl.setValue('');
						return clearFn();
					}
				}, _('Clear Log'));
				return E('div', { class: 'nk-btn-row', style: 'margin:0' }, [btnTop, btnClear]);
			};
		}

		// Tab 1 (Default): App Log
		addLogTab('app_log', _('App Log'), '_app_log', appLog, () => nikki.getAppLog(), () => nikki.clearAppLog());

		// Tab 2: Core Log
		addLogTab('core_log', _('Core Log'), '_core_log', coreLog, () => nikki.getCoreLog(), () => nikki.clearCoreLog());

		// Tab 3: Log Config
		s.tab('log_config', _('Log Config'));
		o = s.taboption('log_config', form.Flag, 'clear_at_stop', _('Clear At Stop'));
		o.rmempty = false;
		o = s.taboption('log_config', form.Flag, 'scheduled_clear', _('Scheduled Clear'));
		o.rmempty = false;
		o = s.taboption('log_config', form.Value, 'scheduled_clear_cron', _('Scheduled Clear Cron'));
		o.retain = true;
		o.rmempty = false;
		o.depends('scheduled_clear', '1');
		o = s.taboption('log_config', form.Value, 'scheduled_clear_size_limit', _('Scheduled Clear Size Limit'));
		o.retain = true;
		o.rmempty = false;
		o.datatype = 'uinteger';
		o.depends('scheduled_clear', '1');
		o = s.taboption('log_config', form.ListValue, 'scheduled_clear_size_limit_unit', _('Scheduled Clear Size Limit Unit'));
		o.retain = true;
		o.rmempty = false;
		o.depends('scheduled_clear', '1');
		o.value('KB', 'KB');
		o.value('MB', 'MB');
		o.value('GB', 'GB');

		// Tab 4: Diagnostic Report
		s.tab('debug_log', '诊断报告（反馈用）', '用于一键打包导出脱敏后的系统信息、路由表、nftables 规则与脱敏配置（Markdown 格式），方便向 Nikki 开发者提交 Issue 排查问题；日常使用无需操作。');
		o = s.taboption('debug_log', form.Button, '_generate_download_debug_log', '导出脱敏诊断报告', '点击后会收集当前路由规则与脱敏配置并下载为 debug.log，敏感字段（密码、订阅链接、节点地址）会自动打码为 *。');
		o.inputstyle = 'action';
		o.inputtitle = '生成并下载诊断报告';
		o.onclick = function () {
			return nikki.debug().then(function () {
				fs.read_direct(nikki.debugLogPath, 'blob').then(function (blob) {
					const url = window.URL.createObjectURL(blob, { type: 'text/markdown' });
					const link = document.createElement('a');
					link.href = url;
					link.download = 'nikki-diagnostic.md';
					document.body.appendChild(link);
					link.click();
					document.body.removeChild(link);
					window.URL.revokeObjectURL(url);
				});
			});
		};

		return m.render();
	}
});
