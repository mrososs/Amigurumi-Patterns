// Placeholder for `dev` scripts whose owning branch has not implemented them yet.
const [app = 'app', branch = 'its feature branch'] = process.argv.slice(2);
console.log(
  `apps/${app}: no dev server in the architecture baseline. It is implemented on ${branch}.`,
);
