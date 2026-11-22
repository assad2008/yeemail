import { parseHTML } from 'linkedom';

// 预览页自身的样式：静态常量，绝不拼接邮件内容。
const PREVIEW_CSS = `
	:host {
		all: initial;
		width: 100%;
		height: 100%;
		font-family: Inter, -apple-system, BlinkMacSystemFont,
					'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
		font-size: 14px;
		line-height: 1.5;
		color: #13181D;
		word-break: break-word;
		overflow: auto;
	}

	h1, h2, h3, h4 {
		font-size: 18px;
		font-weight: 700;
	}

	p {
		margin: 0;
	}

	a {
		text-decoration: none;
		color: #0E70DF;
	}

	.shadow-content {
		background: #FFFFFF;
		width: fit-content;
		height: fit-content;
		min-width: 100%;
	}

	img:not(table img) {
		max-width: 100% !important;
		height: auto !important;
	}
`;

export default function emailHtmlTemplate(html, nonce) {

	const { document } = parseHTML(html);
	document.querySelectorAll('script').forEach(script => script.remove());
	// 去掉内联事件和 javascript: 伪协议，避免 innerHTML 后再执行。
	document.querySelectorAll('*').forEach(el => {
		for (const name of el.getAttributeNames()) {
			const lower = name.toLowerCase();
			if (lower.startsWith('on') || lower === 'srcdoc') {
				el.removeAttribute(name);
				continue;
			}
			if (!['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background'].includes(lower)) {
				continue;
			}
			const value = (el.getAttribute(name) || '').trim();
			if (/^(javascript|vbscript):/i.test(value)) {
				el.removeAttribute(name);
			}
		}
	});
	html = document.toString();
	html = html.replace(/{{domain}}/g, '/');
	// 邮件 HTML 只作为字符串数据下发；\\u003C 防止 </script> 提前闭合内联脚本。
	const safeHtmlJson = JSON.stringify(html).replace(/</g, '\\u003C');
	const nonceAttr = nonce ? ` nonce="${nonce}"` : '';

	return `<!DOCTYPE html>
<html lang='en' >
<head>
    <meta charset='UTF-8'>
    <meta name='viewport' content='width=device-width, initial-scale=1.0'>
    <style>
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            background: #FFF;
        }

        .content-box {
        		padding: 15px 10px;
            width: 100%;
            height: 100%;
            overflow: auto; /* 改为 auto 允许滚动 */
            font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }

        .content-html {
            width: 100%;
            height: 100%;
        }
    </style>
</head>
<body>
    <div class='content-box'>
        <div id='container' class='content-html'></div>
    </div>

    <script${nonceAttr}>
        var PREVIEW_CSS = ${JSON.stringify(PREVIEW_CSS)};
        var EMAIL_HTML = ${safeHtmlJson};

        function renderHTML(sourceHtml) {
            var container = document.getElementById('container');
            var shadowRoot = container.attachShadow({ mode: 'open' });

            // 邮件 HTML 只交给 DOMParser 当数据解析，不再拼进 innerHTML 字符串。
            var parsed = new DOMParser().parseFromString(sourceHtml || '', 'text/html');

            var style = document.createElement('style');
            style.textContent = PREVIEW_CSS;

            var content = document.createElement('div');
            content.className = 'shadow-content';

            // body 的 style 走 CSSOM：属性值里的尖括号不会被当成 HTML 标签。
            if (parsed.body && parsed.body.style && parsed.body.style.cssText) {
                content.style.cssText = parsed.body.style.cssText;
            }

            if (parsed.head) {
                Array.from(parsed.head.querySelectorAll('style')).forEach(function (node) {
                    content.appendChild(document.importNode(node, true));
                });
            }

            if (parsed.body) {
                Array.from(parsed.body.childNodes).forEach(function (node) {
                    content.appendChild(document.importNode(node, true));
                });
            }

            // 双保险：脚本类节点一律不进入 shadow root。
            Array.from(content.querySelectorAll('script,iframe,object,embed,link,meta,base,frame'))
                .forEach(function (node) { node.remove(); });

            while (shadowRoot.firstChild) {
                shadowRoot.removeChild(shadowRoot.firstChild);
            }
            shadowRoot.appendChild(style);
            shadowRoot.appendChild(content);

            autoScale(shadowRoot, container);
        }

        function autoScale(shadowRoot, container) {

            if (!shadowRoot || !container) return;

            var parent = container;
            var shadowContent = shadowRoot.querySelector('.shadow-content');

            if (!shadowContent) return;

            var parentWidth = parent.offsetWidth;
            var childWidth = shadowContent.scrollWidth;

            if (childWidth === 0) return;

            var scale = parentWidth / childWidth;

            var hostElement = shadowRoot.host;
            hostElement.style.zoom = scale;
        }

        renderHTML(EMAIL_HTML);
    </script>
</body>
</html>`
}
