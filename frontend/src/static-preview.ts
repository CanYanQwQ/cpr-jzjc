// Generated markup never enters the plugin DOM. Parse it in an inert template,
// rebuild an allowlisted static document, then display it in an empty sandbox.
const htmlTags = new Set('div span main section article header footer nav figure figcaption p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table tbody thead tfoot tr td th caption colgroup col strong b em i u s small sup sub mark br hr pre code blockquote details summary'.split(' '))
const svgTags = new Set('svg g path circle ellipse rect line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask pattern filter fegaussianblur feoffset feblend fecolormatrix fecomposite feflood femerge femergenode fedropshadow use symbol animate animatetransform animatemotion mpath title desc'.split(' '))
const attributes = new Set('id class title role aria-label aria-hidden width height viewbox preserveaspectratio x y x1 y1 x2 y2 cx cy r rx ry d points dx dy rotate textlength lengthadjust transform transform-origin fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity opacity color font-size font-family font-weight text-anchor dominant-baseline clip-path clip-rule mask filter offset stop-color stop-opacity gradientunits gradienttransform spreadmethod patternunits patterncontentunits patterntransform marker-start marker-mid marker-end stddeviation in in2 result mode type values operator k1 k2 k3 k4 flood-color flood-opacity colspan rowspan open'.split(' '))
const animatedAttributes = new Set('x y x1 y1 x2 y2 cx cy r rx ry d points dx dy transform fill fill-opacity stroke stroke-width stroke-dashoffset stroke-opacity opacity offset stop-color stop-opacity'.split(' '))
const animationAttributes = new Set('attributename attributetype from to by values keytimes keysplines calcmode dur begin end repeatcount repeatdur fill additive accumulate type path keypoints rotate'.split(' '))
const styleProperties = new Set(`display position inset inset-block inset-inline top right bottom left z-index box-sizing width height min-width min-height max-width max-height aspect-ratio
margin margin-top margin-right margin-bottom margin-left margin-inline margin-block padding padding-top padding-right padding-bottom padding-left padding-inline padding-block
overflow overflow-x overflow-y overflow-wrap white-space word-break text-overflow visibility opacity color background background-color background-image background-size background-position background-repeat background-clip
border border-width border-style border-color border-top border-right border-bottom border-left border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius outline outline-offset box-shadow
font font-family font-size font-weight font-style font-variant line-height letter-spacing word-spacing text-align text-decoration text-transform text-shadow text-indent vertical-align list-style list-style-type
flex flex-direction flex-wrap flex-flow flex-grow flex-shrink flex-basis align-items align-content align-self justify-content justify-items justify-self gap row-gap column-gap order
grid grid-template grid-template-columns grid-template-rows grid-template-areas grid-auto-flow grid-auto-columns grid-auto-rows grid-column grid-column-start grid-column-end grid-row grid-row-start grid-row-end grid-area place-items place-content place-self
transform transform-origin transform-box translate rotate scale perspective perspective-origin backface-visibility
animation animation-name animation-duration animation-delay animation-timing-function animation-iteration-count animation-direction animation-fill-mode animation-play-state
transition transition-property transition-duration transition-delay transition-timing-function content counter-reset counter-increment
fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity
clip-path clip-rule mask filter stop-color stop-opacity flood-color flood-opacity paint-order text-anchor dominant-baseline object-fit object-position isolation mix-blend-mode`.split(/\s+/))
const svgNamespace = 'http://www.w3.org/2000/svg'

function staticValue(value: string) {
  // Escapes/comments can disguise URL tokens. Static previews do not need them.
  if (/[\\<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) || value.includes('/*')) return false
  if (/(?:image-set|image|cross-fade|paint|src|expression)\s*\(/i.test(value)) return false
  // Local SVG paint/clip references are the only permitted URL values.
  const localOnly = value.replace(/url\(\s*(['"]?)#[a-zA-Z_][\w:.-]*\1\s*\)/gi, '')
  return !/url\s*\(|(?:https?|file|data|javascript|blob):|\/\//i.test(localOnly)
}

function declarations(style: CSSStyleDeclaration) {
  const result: string[] = []
  for (const property of Array.from(style)) {
    if (!styleProperties.has(property) && !/^--[\w-]+$/.test(property)) continue
    const value = style.getPropertyValue(property)
    if (staticValue(value)) result.push(`${property}:${value}${style.getPropertyPriority(property) ? '!important' : ''}`)
  }
  return result.join(';')
}

function rules(list: CSSRuleList, depth = 0): string {
  if (depth > 12) return ''
  return Array.from(list).slice(0, 1000).map(rule => {
    if (rule instanceof CSSStyleRule) return `${rule.selectorText}{${declarations(rule.style)}}`
    if (rule instanceof CSSKeyframesRule) return `@keyframes ${rule.name}{${rules(rule.cssRules, depth + 1)}}`
    if (rule instanceof CSSKeyframeRule) return `${rule.keyText}{${declarations(rule.style)}}`
    if (rule instanceof CSSMediaRule) return `@media ${rule.conditionText}{${rules(rule.cssRules, depth + 1)}}`
    if (rule instanceof CSSSupportsRule) return `@supports ${rule.conditionText}{${rules(rule.cssRules, depth + 1)}}`
    return ''
  }).join('')
}

function stylesheet(source: string) {
  try {
    // Constructed sheets are never attached; replaceSync discards @import.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(source)
    // Raw-text elements must not serialize a model-supplied closing style tag.
    return rules(sheet.cssRules).replace(/</g, '\\3c ')
  } catch { return '' }
}

export function staticPreview(source: string) {
  const input = document.createElement('template')
  input.innerHTML = source.slice(0, 256000).replace(/^\s*```(?:html)?\s*\n([\s\S]*?)\n```\s*$/i, '$1')
  const output = document.createElement('template')
  let nodes = 0
  function copy(node: Node, target: Node, depth: number) {
    if (++nodes > 5000 || depth > 64) return
    if (node.nodeType === Node.TEXT_NODE) { target.appendChild(document.createTextNode(node.textContent ?? '')); return }
    if (!(node instanceof Element)) return
    const name = node.localName.toLowerCase()
    if (['html', 'head', 'body'].includes(name)) {
      for (const child of Array.from(node.childNodes)) copy(child, target, depth + 1)
      return
    }
    if (name === 'style') {
      const style = document.createElement('style')
      style.textContent = stylesheet(node.textContent ?? '')
      target.appendChild(style)
      return
    }
    const svg = node.namespaceURI === svgNamespace
    if (!(svg ? svgTags : htmlTags).has(name)) return
    const animation = ['animate', 'animatetransform', 'animatemotion'].includes(name)
    if (animation && name !== 'animatemotion' && !animatedAttributes.has((node.getAttribute('attributeName') ?? '').toLowerCase())) return
    const clean = svg ? document.createElementNS(svgNamespace, node.localName) : document.createElement(name)
    for (const attribute of Array.from(node.attributes)) {
      const key = attribute.name.toLowerCase(), value = attribute.value
      if (key === 'style') {
        const holder = document.createElement('span')
        holder.style.cssText = value
        const safe = declarations(holder.style)
        if (safe) clean.setAttribute('style', safe)
      } else if ((key === 'href' || key === 'xlink:href') && svg && /^#[a-zA-Z_][\w:.-]*$/.test(value)) {
        clean.setAttribute('href', value)
      } else if ((attributes.has(key) || (animation && animationAttributes.has(key))) && staticValue(value)) {
        clean.setAttribute(attribute.name, value)
      }
    }
    for (const child of Array.from(node.childNodes)) copy(child, clean, depth + 1)
    target.appendChild(clean)
  }
  for (const child of Array.from(input.content.childNodes)) copy(child, output.content, 0)
  const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; connect-src 'none'; frame-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html{color-scheme:light}body{margin:12px;overflow-wrap:anywhere}svg{max-width:100%}*{box-sizing:border-box}</style></head><body>${output.innerHTML}</body></html>`
}
