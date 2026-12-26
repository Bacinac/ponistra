// The token of an account Projects keeps, for `claude` in a chat's shell (shell/claude).
import { tokenOf } from './accounts.mjs';

const id = process.argv[2];
const token = tokenOf(id);
if (!token) {
  process.stderr.write(
    `claude: the account ${id} this chat runs on is no longer kept in Projects\n`,
  );
  process.exit(1);
}
process.stdout.write(token);
