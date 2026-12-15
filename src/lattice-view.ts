import { CX, CY, OPP, Q, WEIGHTS } from './solver/lattice.ts'

// Keep the diagram and inspector on the solver's direction convention (y increases upward).
export function mountLattice() {
  const grid = document.querySelector<HTMLElement>('#grid')!
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '-150 -150 300 300')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = '<path class="guide" d="M-106 -106H106V106H-106Z" />'
  grid.append(svg)

  const nodes = Array.from({ length: Q }, (_, i) => {
    const x = CX[i]!, y = CY[i]!
    const node = document.createElement('button')
    node.textContent = String(i)
    node.setAttribute('aria-label', `方向 ${i}，速度 (${x}, ${y})`)
    node.style.left = (50 + x * 106 / 3) + '%'
    node.style.top = (50 - y * 106 / 3) + '%'
    node.onclick = () => select(i)
    grid.append(node)

    const arrow = document.createElementNS(svg.namespaceURI, 'path')
    if (i !== 0) {
      const length = Math.hypot(x, y) * 106 - 31
      arrow.setAttribute('d', `M26 0 H${length} m-8 -5 8 5 -8 5`)
      arrow.setAttribute('transform', `rotate(${Math.atan2(-y, x) * 180 / Math.PI})`)
      svg.append(arrow)
    }
    return { node, arrow }
  })

  function select(index: number) {
    nodes.forEach(({ node, arrow }, i) => {
      const state = i === index ? 'selected' : i === OPP[index] ? 'paired' : ''
      node.className = state
      node.setAttribute('aria-pressed', String(i === index))
      arrow.setAttribute('class', state)
    })
    const w = WEIGHTS[index]!
    document.querySelector('#index')!.textContent = String(index)
    document.querySelector('#velocity')!.textContent = `(${CX[index]}, ${CY[index]})`
    document.querySelector('#weight')!.textContent = w === 4 / 9 ? '4/9' : '1/' + 1 / w
    document.querySelector('#opposite')!.textContent = String(OPP[index])
  }
  select(5)
}
