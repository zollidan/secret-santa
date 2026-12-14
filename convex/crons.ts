import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()

// Раз в минуту: закрывает регистрацию по дедлайну и запускает жеребьёвку,
// когда счётчик закончился.
crons.interval('process secret santa deadlines', { minutes: 1 }, internal.events.processDeadlines, {})
crons.interval('materialize expired credentials', { minutes: 1 }, internal.events.processExpirations, {})

export default crons
