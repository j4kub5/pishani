import type {Entry} from '../data/repository/types'
export function RepoDeckStatus({entry}:{entry:Entry}){
  const {owner,repo,branch,directory}=entry.config
  return <span className="repo-deck-status">
    <span>GitHub · {owner}/{repo} · {branch}{directory?' / '+directory:''}</span>
    {entry.status==='missing'&&<strong>Removed from repo</strong>}
    {entry.status==='disconnected'&&<strong>Disconnected</strong>}
  </span>
}
