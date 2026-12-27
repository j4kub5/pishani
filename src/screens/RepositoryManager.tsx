import type {RepoDeckStore} from '../store/repoDeckStore'
import type {RepoSync} from '../store/repoSync'
export type RepositoryManagerProps={cache?:RepoDeckStore;sync:RepoSync;lock?:<T>(fn:()=>T)=>Promise<T>;externalChange?:boolean;canWrite?:boolean;now?:()=>number}
export function RepositoryManager(_props:RepositoryManagerProps){return <section aria-label="Deck repositories"><h2>Deck repositories</h2></section>}
