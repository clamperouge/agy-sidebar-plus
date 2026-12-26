/* global ASP_PALETTE */

/**
 * Generates #asp-style strictly from official @radix-ui/colors@3.0.0 Light & Dark hex values.
 * Enforces 0.5px borders, concentric radii, max 2 font sizes (12px / 13px), and zero flashy animations.
 */
function aspBuildCss() {
  'use strict';

  var palette = (typeof ASP_PALETTE === 'object' && ASP_PALETTE) ? ASP_PALETTE : { colorKeys: [], scales: {} };
  var scales = palette.scales || {};
  var colorKeys = Array.isArray(palette.colorKeys) ? palette.colorKeys : [];
  var slate = scales.slate || { light: {}, dark: {} };

  var lines = [];

  function pushScaleVars(selector, scaleObj) {
    var parts = [];
    for (var step = 1; step <= 12; step += 1) {
      if (scaleObj && scaleObj[step]) {
        parts.push('--asp-slate-' + step + ':' + scaleObj[step] + ';');
      }
    }
    if (parts.length > 0) {
      lines.push(selector + '{' + parts.join('') + '}');
    }
  }

  // Neutral slate scale (light default, dark override)
  pushScaleVars(':root', slate.light);
  pushScaleVars('body.theme-dark, html.dark, [data-asp-theme="dark"]', slate.dark);

  // Default accent fallback variables (exact Radix blue)
  var blue = scales.blue || { light: {}, dark: {} };
  lines.push(':root{--asp-default-s3:' + (blue.light[3] || slate.light[3]) + ';--asp-default-s6:' + (blue.light[6] || slate.light[6]) + ';--asp-default-s9:' + (blue.light[9] || slate.light[9]) + ';--asp-default-s11:' + (blue.light[11] || slate.light[11]) + ';}');
  lines.push('body.theme-dark, html.dark, [data-asp-theme="dark"]{--asp-default-s3:' + (blue.dark[3] || slate.dark[3]) + ';--asp-default-s6:' + (blue.dark[6] || slate.dark[6]) + ';--asp-default-s9:' + (blue.dark[9] || slate.dark[9]) + ';--asp-default-s11:' + (blue.dark[11] || slate.dark[11]) + ';}');

  // Semantic badge color variables (amber, blue, grass)
  var semList = ['amber', 'blue', 'grass'];
  for (var si = 0; si < semList.length; si += 1) {
    var sk = semList[si];
    var ss = scales[sk];
    if (!ss) continue;
    lines.push(':root{--asp-' + sk + '-s3:' + ss.light[3] + ';--asp-' + sk + '-s6:' + ss.light[6] + ';--asp-' + sk + '-s9:' + ss.light[9] + ';--asp-' + sk + '-s11:' + ss.light[11] + ';}');
    lines.push('body.theme-dark, html.dark, [data-asp-theme="dark"]{--asp-' + sk + '-s3:' + ss.dark[3] + ';--asp-' + sk + '-s6:' + ss.dark[6] + ';--asp-' + sk + '-s9:' + ss.dark[9] + ';--asp-' + sk + '-s11:' + ss.dark[11] + ';}');
  }

  // All 8 project / conversation Radix color tokens
  for (var ci = 0; ci < colorKeys.length; ci += 1) {
    var key = colorKeys[ci];
    var sc = scales[key];
    if (!sc) continue;
    lines.push(
      '[data-asp-color="' + key + '"]{' +
      '--asp-s3:' + sc.light[3] + ';' +
      '--asp-s4:' + sc.light[4] + ';' +
      '--asp-s6:' + sc.light[6] + ';' +
      '--asp-s9:' + sc.light[9] + ';' +
      '--asp-s11:' + sc.light[11] + ';' +
      '--asp-s12:' + sc.light[12] + ';' +
      '}'
    );
    lines.push(
      'body.theme-dark [data-asp-color="' + key + '"],' +
      'html.dark [data-asp-color="' + key + '"],' +
      '[data-asp-theme="dark"] [data-asp-color="' + key + '"]{' +
      '--asp-s3:' + sc.dark[3] + ';' +
      '--asp-s4:' + sc.dark[4] + ';' +
      '--asp-s6:' + sc.dark[6] + ';' +
      '--asp-s9:' + sc.dark[9] + ';' +
      '--asp-s11:' + sc.dark[11] + ';' +
      '--asp-s12:' + sc.dark[12] + ';' +
      '}'
    );
    lines.push(
      '.asp-swatch[data-asp-swatch="' + key + '"]{' +
      'background:' + sc.light[9] + ';' +
      'border-color:' + sc.light[7] + ';' +
      '}'
    );
    lines.push(
      'body.theme-dark .asp-swatch[data-asp-swatch="' + key + '"],' +
      'html.dark .asp-swatch[data-asp-swatch="' + key + '"],' +
      '[data-asp-theme="dark"] .asp-swatch[data-asp-swatch="' + key + '"]{' +
      'background:' + sc.dark[9] + ';' +
      'border-color:' + sc.dark[7] + ';' +
      '}'
    );
  }

  // Host flex layout so recent panel sits cleanly above virtual list
  lines.push(
    '.asp-list-host{' +
    'display:flex!important;' +
    'flex-direction:column!important;' +
    'overflow:hidden!important;' +
    '}'
  );
  lines.push(
    '.asp-list-host>[data-testid="conversation-list-sidebar"]{' +
    'flex:1 1 0%!important;' +
    'min-height:0!important;' +
    'height:auto!important;' +
    '}'
  );

  // Recent timeline panel
  lines.push(
    '[data-asp-recent-panel]{' +
    'flex:0 0 auto;' +
    'display:flex;' +
    'flex-direction:column;' +
    'padding:4px 8px 6px 8px;' +
    'border-bottom:0.5px solid var(--asp-slate-6);' +
    'font-size:12px;' +
    'color:var(--asp-slate-12);' +
    'box-sizing:border-box;' +
    'user-select:none;' +
    '}'
  );
  lines.push(
    '.asp-recent-header{' +
    'height:28px;' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:4px;' +
    'padding:0 4px 0 0;' +
    'box-sizing:border-box;' +
    '}'
  );
  lines.push(
    '.asp-recent-toggle{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'gap:4px;' +
    'min-width:0;' +
    'border:none;' +
    'background:transparent;' +
    'color:var(--asp-slate-11);' +
    'font-size:12px;' +
    'font-weight:500;' +
    'padding:2px 6px 2px 4px;' +
    'border-radius:6px;' +
    'cursor:pointer;' +
    'transition:background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-recent-toggle:hover{' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-chevron{' +
    'width:12px;' +
    'height:12px;' +
    'flex:0 0 12px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'transition:transform 120ms ease;' +
    '}'
  );
  lines.push('.asp-chevron[data-asp-collapsed="true"]{transform:rotate(-90deg);}');
  lines.push(
    '.asp-recent-header-actions{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'gap:4px;' +
    'flex:0 0 auto;' +
    '}'
  );
  lines.push(
    '.asp-unread-pill{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'min-width:16px;' +
    'height:16px;' +
    'padding:0 5px;' +
    'border-radius:999px;' +
    'font-size:12px;' +
    'line-height:1;' +
    'background:var(--asp-grass-s3);' +
    'border:0.5px solid var(--asp-grass-s6);' +
    'color:var(--asp-grass-s11);' +
    'box-sizing:border-box;' +
    '}'
  );
  lines.push(
    '.asp-mark-all-btn{' +
    'border:0.5px solid transparent;' +
    'background:transparent;' +
    'color:var(--asp-slate-11);' +
    'font-size:12px;' +
    'padding:2px 6px;' +
    'border-radius:6px;' +
    'cursor:pointer;' +
    'white-space:nowrap;' +
    'transition:background-color 120ms ease,border-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-mark-all-btn:hover{' +
    'background:var(--asp-slate-3);' +
    'border-color:var(--asp-slate-6);' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-recent-body{' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:1px;' +
    'max-height:calc(var(--asp-recent-max-h,192px) + 4px);' +
    'padding-bottom:4px;' +
    'overflow-y:auto;' +
    'overflow-x:hidden;' +
    'box-sizing:border-box;' +
    'scrollbar-width:thin;' +
    'scrollbar-color:var(--asp-slate-7) transparent;' +
    '}'
  );
  lines.push('.asp-recent-body::-webkit-scrollbar{width:4px;}');
  lines.push('.asp-recent-body::-webkit-scrollbar-thumb{background:var(--asp-slate-7);border-radius:4px;}');
  lines.push('.asp-recent-body::-webkit-scrollbar-track{background:transparent;}');
  lines.push('.asp-recent-body[hidden]{display:none;}');
  lines.push(
    '.asp-recent-empty{' +
    'padding:8px 6px;' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    '}'
  );

  // Recent rows (32px height, 8px radius, concentric 4px/6px inner controls)
  lines.push(
    '.asp-recent-row{' +
    'position:relative;' +
    'height:32px;' +
    'flex:0 0 32px;' +
    'display:flex;' +
    'align-items:center;' +
    'gap:6px;' +
    'padding:0 6px 0 8px;' +
    'border-radius:8px;' +
    'border:0.5px solid transparent;' +
    'cursor:pointer;' +
    'font-size:13px;' +
    'color:var(--asp-slate-12);' +
    'box-sizing:border-box;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push('.asp-recent-row:hover{background:var(--asp-slate-3);}');
  lines.push(
    '.asp-recent-row[data-asp-conv-override="true"]{' +
    'background:var(--asp-s3);' +
    'border-color:var(--asp-s6);' +
    '}'
  );
  lines.push(
    '.asp-recent-row[data-asp-conv-override="true"]:hover{' +
    'background:var(--asp-s4);' +
    '}'
  );
  lines.push(
    '.asp-recent-row[data-asp-active="true"]{' +
    'background:var(--asp-s3,var(--asp-slate-3));' +
    'color:var(--asp-slate-12);' +
    'font-weight:500;' +
    '}'
  );
  lines.push(
    '.asp-recent-row[data-asp-active="true"]::before{' +
    'content:"";' +
    'position:absolute;' +
    'left:2px;' +
    'top:6px;' +
    'bottom:6px;' +
    'width:2.5px;' +
    'border-radius:999px;' +
    'background:var(--asp-s9,var(--asp-default-s9));' +
    'pointer-events:none;' +
    '}'
  );
  lines.push(
    '.asp-recent-lead{' +
    'width:16px;' +
    'height:16px;' +
    'flex:0 0 16px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    '}'
  );
  lines.push(
    '.asp-dot{' +
    'width:6px;' +
    'height:6px;' +
    'border-radius:999px;' +
    'background:var(--asp-s9,var(--asp-slate-9));' +
    'display:inline-block;' +
    '}'
  );
  lines.push(
    '.asp-recent-title{' +
    'flex:1 1 0%;' +
    'min-width:0;' +
    'overflow:hidden;' +
    'text-overflow:ellipsis;' +
    'white-space:nowrap;' +
    'font-size:13px;' +
    '}'
  );
  lines.push(
    '.asp-recent-tail{' +
    'flex:0 0 auto;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:flex-end;' +
    'gap:4px;' +
    'transition:opacity 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-time{' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    'white-space:nowrap;' +
    'transition:opacity 120ms ease;' +
    '}'
  );
  lines.push('.asp-recent-row:hover .asp-time,.asp-recent-row:focus-within .asp-time,.asp-recent-row:hover .asp-recent-tail,.asp-recent-row:focus-within .asp-recent-tail{opacity:0;pointer-events:none;}');

  // Shared icon slot
  lines.push(
    '.asp-icon-slot{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'width:15px;' +
    'height:15px;' +
    'flex:0 0 15px;' +
    'margin-right:4px;' +
    'vertical-align:middle;' +
    'line-height:1;' +
    'font-size:12px;' +
    '}'
  );
  lines.push(
    '.asp-recent-lead .asp-icon-slot{' +
    'margin-right:0;' +
    'width:16px;' +
    'height:16px;' +
    'flex:0 0 16px;' +
    '}'
  );
  lines.push(
    '.asp-icon-img{' +
    'width:14px;' +
    'height:14px;' +
    'border-radius:4px;' +
    'object-fit:cover;' +
    'display:block;' +
    '}'
  );
  lines.push(
    '.asp-icon-emoji{' +
    'font-size:12px;' +
    'line-height:1;' +
    'display:inline-block;' +
    '}'
  );

  // Project header styling (button sibling edit trigger, never nested button)
  lines.push(
    '[data-testid="project-header-container"]{' +
    'position:relative;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"][data-asp-project-styled="true"]{' +
    'background:var(--asp-s3)!important;' +
    'border:0.5px solid var(--asp-s6)!important;' +
    'border-radius:8px!important;' +
    'overflow:hidden;' +
    'box-sizing:border-box;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"][data-asp-project-styled="true"] [data-testid="project-header"]{' +
    'background:transparent!important;' +
    'background-color:transparent!important;' +
    'color:var(--asp-s12,var(--asp-slate-12))!important;' +
    'border-radius:8px!important;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"][data-asp-project-styled="true"] [data-testid="project-header"] svg{' +
    'color:var(--asp-s11,var(--asp-slate-11))!important;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"][data-asp-has-icon="true"] [data-testid="project-header"] svg:first-of-type{' +
    'display:none!important;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"][data-asp-project-styled="true"]:hover{' +
    'background:var(--asp-s4)!important;' +
    '}'
  );
  lines.push(
    '.asp-edit-btn{' +
    'position:absolute;' +
    'right:54px;' +
    'top:50%;' +
    'transform:translateY(-50%);' +
    'width:20px;' +
    'height:20px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'padding:0;' +
    'border-radius:4px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-2);' +
    'color:var(--asp-slate-11);' +
    'cursor:pointer;' +
    'opacity:0;' +
    'pointer-events:none;' +
    'z-index:3;' +
    'transition:opacity 120ms ease,background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '[data-testid="project-header-container"]:hover .asp-edit-btn,' +
    '[data-testid="project-header-container"]:focus-within .asp-edit-btn{' +
    'opacity:1;' +
    'pointer-events:auto;' +
    '}'
  );
  lines.push(
    '.asp-edit-btn:hover{' +
    'background:var(--asp-slate-4);' +
    'color:var(--asp-slate-12);' +
    '}'
  );

  // Native conversation rows: inherit bar, single override, and active highlight
  lines.push(
    '[data-testid="conversation-row-sidebar"][data-asp-inherit="true"]::before,' +
    '[data-testid="conversation-row-sidebar"][data-asp-active="true"]::before{' +
    'content:"";' +
    'position:absolute;' +
    'left:2px;' +
    'top:6px;' +
    'bottom:6px;' +
    'width:2.5px;' +
    'border-radius:999px;' +
    'background:var(--asp-s9,var(--asp-default-s9));' +
    'pointer-events:none;' +
    'z-index:2;' +
    '}'
  );
  lines.push(
    '[data-testid="conversation-row-sidebar"][data-asp-conv-override="true"]{' +
    'background-color:var(--asp-s3)!important;' +
    'color:var(--asp-slate-12)!important;' +
    '--row-bg:var(--asp-s3)!important;' +
    'border:0.5px solid var(--asp-s6)!important;' +
    'border-radius:8px!important;' +
    'box-sizing:border-box;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push(
    '[data-testid="conversation-row-sidebar"][data-asp-conv-override="true"]:hover{' +
    'background-color:var(--asp-s4)!important;' +
    '--row-bg:var(--asp-s4)!important;' +
    '}'
  );
  lines.push(
    '[data-testid="conversation-row-sidebar"][data-asp-active="true"]{' +
    'background-color:var(--asp-s3,var(--asp-slate-3))!important;' +
    'color:var(--asp-slate-12)!important;' +
    '--row-bg:var(--asp-s3,var(--asp-slate-3))!important;' +
    'font-weight:500;' +
    '}'
  );

  // Row edit button (hover-reveal, left of native archive/kebab buttons)
  lines.push(
    '.asp-row-edit-btn{' +
    'position:absolute;' +
    'top:50%;' +
    'transform:translateY(-50%);' +
    'right:56px;' +
    'width:20px;' +
    'height:20px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'padding:0;' +
    'border-radius:4px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--row-bg,var(--asp-slate-2));' +
    'color:var(--asp-slate-11);' +
    'cursor:pointer;' +
    'opacity:0;' +
    'pointer-events:none;' +
    'z-index:4;' +
    'transition:opacity 120ms ease,background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-recent-row .asp-row-edit-btn{' +
    'right:6px;' +
    'background:var(--asp-slate-2);' +
    '}'
  );
  lines.push(
    '[data-testid="conversation-row-sidebar"]:hover .asp-row-edit-btn,' +
    '[data-testid="conversation-row-sidebar"]:focus-within .asp-row-edit-btn,' +
    '.asp-recent-row:hover .asp-row-edit-btn,' +
    '.asp-recent-row:focus-within .asp-row-edit-btn{' +
    'opacity:1;' +
    'pointer-events:auto;' +
    '}'
  );
  lines.push(
    '.asp-row-edit-btn:hover{' +
    'background:var(--asp-slate-4);' +
    'color:var(--asp-slate-12);' +
    '}'
  );

  // Badges (static pill, 0.5px border, zero animations)
  lines.push(
    '.asp-badge{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'height:18px;' +
    'padding:0 5px;' +
    'border-radius:4px;' +
    'font-size:12px;' +
    'font-weight:500;' +
    'line-height:1;' +
    'white-space:nowrap;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-11);' +
    'box-sizing:border-box;' +
    'transition:opacity 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-badge[data-asp-state="waiting"]{' +
    'background:var(--asp-amber-s3);' +
    'border-color:var(--asp-amber-s6);' +
    'color:var(--asp-amber-s11);' +
    '}'
  );
  lines.push(
    '.asp-badge[data-asp-state="running"]{' +
    'background:var(--asp-blue-s3);' +
    'border-color:var(--asp-blue-s6);' +
    'color:var(--asp-blue-s11);' +
    '}'
  );
  lines.push(
    '.asp-badge[data-asp-state="done"]{' +
    'background:var(--asp-grass-s3);' +
    'border-color:var(--asp-grass-s6);' +
    'color:var(--asp-grass-s11);' +
    'cursor:pointer;' +
    '}'
  );
  lines.push(
    '.asp-badge-native{' +
    'margin-right:4px;' +
    'vertical-align:middle;' +
    '}'
  );
  lines.push(
    '[data-testid="conversation-row-sidebar"]:hover .asp-badge,' +
    '[data-testid="conversation-row-sidebar"]:focus-within .asp-badge{' +
    'opacity:0;' +
    'pointer-events:none;' +
    '}'
  );

  // Floating appearance popover (concentric: outer 10px radius, 4px padding, inner 6px radius)
  lines.push(
    '[data-asp-popover]{' +
    'position:fixed;' +
    'z-index:2147483000;' +
    'width:248px;' +
    'padding:4px;' +
    'border-radius:10px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-2);' +
    'color:var(--asp-slate-12);' +
    'font-size:12px;' +
    'box-sizing:border-box;' +
    'box-shadow:0 8px 24px color-mix(in srgb,var(--asp-slate-12) 14%,transparent);' +
    '}'
  );
  lines.push(
    '.asp-popover-inner{' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:8px;' +
    'padding:6px;' +
    'border-radius:6px;' +
    '}'
  );
  lines.push(
    '.asp-popover-head{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    '}'
  );
  lines.push(
    '.asp-popover-title-wrap{' +
    'min-width:0;' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:1px;' +
    '}'
  );
  lines.push(
    '.asp-popover-title{' +
    'font-size:13px;' +
    'font-weight:600;' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-popover-subtitle{' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    'overflow:hidden;' +
    'text-overflow:ellipsis;' +
    'white-space:nowrap;' +
    '}'
  );
  lines.push(
    '.asp-popover-close{' +
    'width:22px;' +
    'height:22px;' +
    'flex:0 0 22px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'border:0.5px solid transparent;' +
    'border-radius:6px;' +
    'background:transparent;' +
    'color:var(--asp-slate-11);' +
    'cursor:pointer;' +
    'padding:0;' +
    'transition:background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-popover-close:hover{' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-popover-section{' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:5px;' +
    '}'
  );
  lines.push(
    '.asp-popover-label{' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    'font-weight:500;' +
    '}'
  );
  lines.push(
    '.asp-swatch-grid{' +
    'display:grid;' +
    'grid-template-columns:repeat(5,minmax(0,1fr));' +
    'gap:6px;' +
    '}'
  );
  lines.push(
    '.asp-swatch{' +
    'height:24px;' +
    'border-radius:6px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-11);' +
    'cursor:pointer;' +
    'padding:0;' +
    'font-size:12px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'box-sizing:border-box;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-swatch[data-asp-selected="true"]{' +
    'outline:0.5px solid var(--asp-slate-12);' +
    'outline-offset:1px;' +
    '}'
  );
  lines.push(
    '.asp-emoji-grid{' +
    'display:grid;' +
    'grid-template-columns:repeat(8,minmax(0,1fr));' +
    'gap:2px;' +
    '}'
  );
  lines.push(
    '.asp-emoji-btn{' +
    'height:24px;' +
    'padding:0;' +
    'border:0.5px solid transparent;' +
    'border-radius:6px;' +
    'background:transparent;' +
    'cursor:pointer;' +
    'font-size:13px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push('.asp-emoji-btn:hover{background:var(--asp-slate-3);}');
  lines.push(
    '.asp-emoji-btn[data-asp-selected="true"]{' +
    'background:var(--asp-slate-4);' +
    'border-color:var(--asp-slate-7);' +
    '}'
  );
  lines.push(
    '.asp-text-input{' +
    'width:100%;' +
    'height:28px;' +
    'padding:0 8px;' +
    'border-radius:6px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-1);' +
    'color:var(--asp-slate-12);' +
    'font-size:12px;' +
    'box-sizing:border-box;' +
    'outline:none;' +
    '}'
  );
  lines.push('.asp-text-input:focus{border-color:var(--asp-default-s9);}');
  lines.push(
    '.asp-upload-row{' +
    'display:flex;' +
    'align-items:center;' +
    'gap:6px;' +
    '}'
  );
  lines.push(
    '.asp-upload-preview{' +
    'width:24px;' +
    'height:24px;' +
    'flex:0 0 24px;' +
    'border-radius:6px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-1);' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    '}'
  );
  lines.push(
    '.asp-btn{' +
    'height:26px;' +
    'padding:0 10px;' +
    'border-radius:6px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-12);' +
    'font-size:12px;' +
    'font-weight:500;' +
    'cursor:pointer;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'white-space:nowrap;' +
    'transition:background-color 120ms ease,border-color 120ms ease;' +
    '}'
  );
  lines.push('.asp-btn:hover{background:var(--asp-slate-4);}');
  lines.push(
    '.asp-btn-primary{' +
    'background:var(--asp-default-s9);' +
    'border-color:var(--asp-default-s9);' +
    'color:var(--asp-slate-1);' +
    '}'
  );
  lines.push('.asp-btn-primary:hover{opacity:0.92;background:var(--asp-default-s9);}');
  lines.push(
    '.asp-popover-hint{' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    '}'
  );
  lines.push(
    '.asp-popover-error{' +
    'font-size:12px;' +
    'color:var(--asp-amber-s11);' +
    'background:var(--asp-amber-s3);' +
    'border:0.5px solid var(--asp-amber-s6);' +
    'border-radius:6px;' +
    'padding:4px 6px;' +
    '}'
  );
  lines.push(
    '.asp-popover-actions{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:6px;' +
    'padding-top:4px;' +
    'border-top:0.5px solid var(--asp-slate-6);' +
    '}'
  );
  lines.push(
    '.asp-settings-btn{' +
    'width:20px;' +
    'height:20px;' +
    'padding:0;' +
    'border-radius:6px;' +
    'border:0.5px solid transparent;' +
    'background:transparent;' +
    'color:var(--asp-slate-11);' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'cursor:pointer;' +
    'transition:background-color 120ms ease,border-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push(
    '.asp-settings-btn:hover{' +
    'background:var(--asp-slate-3);' +
    'border-color:var(--asp-slate-6);' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-setting-row{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    'min-height:26px;' +
    '}'
  );
  lines.push(
    '.asp-seg{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'gap:2px;' +
    'padding:2px;' +
    'border-radius:8px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-2);' +
    '}'
  );
  lines.push(
    '.asp-seg-btn{' +
    'height:20px;' +
    'padding:0 7px;' +
    'border:none;' +
    'border-radius:6px;' +
    'background:transparent;' +
    'color:var(--asp-slate-11);' +
    'font-size:12px;' +
    'cursor:pointer;' +
    'transition:background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push('.asp-seg-btn:hover{color:var(--asp-slate-12);}');
  lines.push(
    '.asp-seg-btn-active{' +
    'background:var(--asp-default-s3);' +
    'color:var(--asp-default-s11);' +
    'font-weight:500;' +
    '}'
  );
  lines.push(
    '.asp-btn-toggle-on{' +
    'background:var(--asp-grass-s3);' +
    'border-color:var(--asp-grass-s6);' +
    'color:var(--asp-grass-s11);' +
    '}'
  );

  // Left-sidebar persistent nav button (anchored below native plugins button)
  lines.push(
    '.asp-nav-btn{' +
    'width:100%;' +
    'height:32px;' +
    'padding:0 10px;' +
    'border:0.5px solid transparent;' +
    'border-radius:8px;' +
    'background:transparent;' +
    'color:var(--asp-slate-12);' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    'font-size:14px;' +
    'font-weight:400;' +
    'cursor:pointer;' +
    'box-sizing:border-box;' +
    'text-align:left;' +
    'transition:background-color 120ms ease,color 120ms ease;' +
    '}'
  );
  lines.push('.asp-nav-btn:hover{background:var(--asp-slate-3);}');
  lines.push(
    '.asp-nav-btn-main{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'gap:8px;' +
    'min-width:0;' +
    'overflow:hidden;' +
    '}'
  );
  lines.push(
    '.asp-nav-btn-icon{' +
    'width:16px;' +
    'height:16px;' +
    'flex:0 0 16px;' +
    'display:inline-flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'color:var(--asp-slate-11);' +
    '}'
  );
  lines.push(
    '.asp-nav-btn-label{' +
    'overflow:hidden;' +
    'text-overflow:ellipsis;' +
    'white-space:nowrap;' +
    'font-size:14px;' +
    '}'
  );
  lines.push('.asp-nav-btn[data-asp-paused="true"] .asp-nav-btn-label{color:var(--asp-slate-11);}');
  lines.push(
    '.asp-nav-btn-pill{' +
    'flex:0 0 auto;' +
    'font-size:12px;' +
    'padding:1px 6px;' +
    'border-radius:999px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-11);' +
    'line-height:1.2;' +
    '}'
  );

  // In-app full settings modal (works on any screen including Home / New Chat / Plugins)
  lines.push(
    '[data-asp-settings-modal]{' +
    'position:fixed;' +
    'inset:0;' +
    'z-index:2147483050;' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:center;' +
    'padding:20px;' +
    'background:color-mix(in srgb,var(--asp-slate-12) 22%,transparent);' +
    'box-sizing:border-box;' +
    '}'
  );
  lines.push(
    'body.theme-dark [data-asp-settings-modal],' +
    'html.dark [data-asp-settings-modal],' +
    '[data-asp-theme="dark"] [data-asp-settings-modal]{' +
    'background:color-mix(in srgb,var(--asp-slate-1) 62%,transparent);' +
    '}'
  );
  lines.push(
    '.asp-modal-dialog{' +
    'width:100%;' +
    'max-width:560px;' +
    'max-height:min(82vh,660px);' +
    'display:flex;' +
    'flex-direction:column;' +
    'border-radius:12px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-1);' +
    'color:var(--asp-slate-12);' +
    'font-size:13px;' +
    'overflow:hidden;' +
    'box-sizing:border-box;' +
    'box-shadow:0 16px 40px color-mix(in srgb,var(--asp-slate-12) 18%,transparent);' +
    '}'
  );
  lines.push(
    '.asp-modal-head{' +
    'flex:0 0 auto;' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    'padding:10px 12px;' +
    'background:var(--asp-slate-2);' +
    'border-bottom:0.5px solid var(--asp-slate-6);' +
    'flex-wrap:wrap;' +
    '}'
  );
  lines.push(
    '.asp-modal-head-left,' +
    '.asp-modal-head-right{' +
    'display:flex;' +
    'align-items:center;' +
    'gap:6px;' +
    'flex-wrap:wrap;' +
    '}'
  );
  lines.push(
    '.asp-modal-title{' +
    'font-size:14px;' +
    'font-weight:600;' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-modal-status{' +
    'display:inline-flex;' +
    'align-items:center;' +
    'gap:5px;' +
    'height:22px;' +
    'padding:0 7px;' +
    'border-radius:6px;' +
    'font-size:12px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-11);' +
    'box-sizing:border-box;' +
    '}'
  );
  lines.push(
    '.asp-modal-status[data-asp-ok="true"]{' +
    'background:var(--asp-grass-s3);' +
    'border-color:var(--asp-grass-s6);' +
    'color:var(--asp-grass-s11);' +
    '}'
  );
  lines.push(
    '.asp-modal-status-dot{' +
    'width:6px;' +
    'height:6px;' +
    'border-radius:999px;' +
    'background:var(--asp-slate-9);' +
    'flex:0 0 6px;' +
    '}'
  );
  lines.push('.asp-modal-status[data-asp-ok="true"] .asp-modal-status-dot{background:var(--asp-grass-s9);}');
  lines.push(
    '.asp-modal-body{' +
    'flex:1 1 auto;' +
    'min-height:0;' +
    'overflow-y:auto;' +
    'padding:10px;' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:10px;' +
    'scrollbar-width:thin;' +
    'scrollbar-color:var(--asp-slate-7) transparent;' +
    '}'
  );
  lines.push('.asp-modal-body::-webkit-scrollbar{width:5px;}');
  lines.push('.asp-modal-body::-webkit-scrollbar-thumb{background:var(--asp-slate-7);border-radius:4px;}');
  lines.push('.asp-modal-body::-webkit-scrollbar-track{background:transparent;}');
  lines.push(
    '.asp-modal-section{' +
    'background:var(--asp-slate-2);' +
    'border:0.5px solid var(--asp-slate-6);' +
    'border-radius:8px;' +
    'padding:4px;' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:2px;' +
    '}'
  );
  lines.push(
    '.asp-modal-section-head{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    'padding:6px 6px 4px;' +
    '}'
  );
  lines.push(
    '.asp-modal-section-title{' +
    'font-size:13px;' +
    'font-weight:600;' +
    'color:var(--asp-slate-12);' +
    '}'
  );
  lines.push(
    '.asp-modal-row{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:10px;' +
    'padding:6px 8px;' +
    'border-radius:6px;' +
    'font-size:13px;' +
    '}'
  );
  lines.push('.asp-modal-row:hover{background:var(--asp-slate-3);}');
  lines.push(
    '.asp-modal-list{' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:4px;' +
    'padding:2px;' +
    '}'
  );
  lines.push(
    '.asp-modal-item{' +
    'border-radius:6px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-1);' +
    'overflow:hidden;' +
    '}'
  );
  lines.push(
    '.asp-modal-item[data-asp-color]{' +
    'background:var(--asp-s3);' +
    'border-color:var(--asp-s6);' +
    '}'
  );
  lines.push(
    '.asp-modal-item-trigger{' +
    'width:100%;' +
    'border:none;' +
    'background:transparent;' +
    'color:var(--asp-slate-12);' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:space-between;' +
    'gap:8px;' +
    'padding:7px 8px;' +
    'cursor:pointer;' +
    'text-align:left;' +
    'font-size:13px;' +
    'box-sizing:border-box;' +
    '}'
  );
  lines.push('.asp-modal-item-trigger:hover{background:var(--asp-slate-3);}');
  lines.push('.asp-modal-item[data-asp-color] .asp-modal-item-trigger:hover{background:var(--asp-s4);}');
  lines.push(
    '.asp-modal-item-main{' +
    'display:flex;' +
    'align-items:center;' +
    'gap:7px;' +
    'min-width:0;' +
    'flex:1 1 auto;' +
    '}'
  );
  lines.push(
    '.asp-modal-item-name{' +
    'overflow:hidden;' +
    'text-overflow:ellipsis;' +
    'white-space:nowrap;' +
    'font-size:13px;' +
    'font-weight:500;' +
    '}'
  );
  lines.push(
    '.asp-modal-item-meta{' +
    'display:flex;' +
    'align-items:center;' +
    'gap:6px;' +
    'flex:0 0 auto;' +
    '}'
  );
  lines.push(
    '.asp-modal-tag{' +
    'font-size:12px;' +
    'padding:1px 6px;' +
    'border-radius:4px;' +
    'border:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-3);' +
    'color:var(--asp-slate-11);' +
    'line-height:1.2;' +
    '}'
  );
  lines.push(
    '.asp-modal-editor{' +
    'padding:8px;' +
    'border-top:0.5px solid var(--asp-slate-6);' +
    'background:var(--asp-slate-2);' +
    'display:flex;' +
    'flex-direction:column;' +
    'gap:8px;' +
    '}'
  );
  lines.push(
    '.asp-modal-editor-actions{' +
    'display:flex;' +
    'align-items:center;' +
    'justify-content:flex-end;' +
    'gap:6px;' +
    '}'
  );
  lines.push(
    '.asp-modal-empty{' +
    'padding:8px;' +
    'font-size:12px;' +
    'color:var(--asp-slate-11);' +
    '}'
  );

  return lines.join('\n');
}
