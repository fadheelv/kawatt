import type { MouseEvent } from 'react'
import {
  Link as RouterLink,
  NavLink as RouterNavLink,
  useLocation,
  useNavigate,
  useResolvedPath,
  type LinkProps,
  type NavLinkProps,
} from 'react-router'
import { canMove, movePage } from '../lib/pageMove'

function useMove(to: LinkProps['to']) {
  const navigate = useNavigate()
  const here = useLocation().pathname
  const there = useResolvedPath(to).pathname
  return (event: MouseEvent<HTMLAnchorElement>) => {
    const plain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
    if (!plain || here === there || !canMove()) return
    event.preventDefault()
    movePage(() => void navigate(to))
  }
}

export function Link(props: LinkProps) {
  const move = useMove(props.to)
  return <RouterLink {...props} onClick={move} />
}

export function NavLink(props: NavLinkProps) {
  const move = useMove(props.to)
  return <RouterNavLink {...props} onClick={move} />
}
