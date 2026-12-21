# Sets up the repository on GitHub: description, topics, discussions, labels, Dependabot alerts, private reports, who may change main and
# release tags, and what workflows may do. Can run again at any time,
# and has to once the repository is public, because GitHub refuses some of it for private ones. Needs the GitHub CLI, signed in as the owner.
param([string]$Repository = 'veniplex/decky')
$ErrorActionPreference = 'Stop'
# Windows PowerShell would put a byte order mark in front of what it pipes into gh, and GitHub then cannot read the JSON.
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
function Invoke-Gh { & gh @args; if ($LASTEXITCODE -ne 0) { Write-Warning "gh $($args -join ' ') failed" } }

Invoke-Gh repo edit $Repository --description 'Decky: a better software for your Stream Decks (e.g. Elgato). Free and open source, no account, no store, no telemetry, but four buddies.' `
    --enable-discussions --enable-issues --enable-wiki=false --enable-projects=false --delete-branch-on-merge --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false `
    --add-topic windows --add-topic stream-deck --add-topic streamdeck --add-topic elgato --add-topic stream-deck-software --add-topic elgato-stream-deck --add-topic dotnet --add-topic csharp --add-topic webview2 --add-topic hardware-monitoring --add-topic mcp --add-topic customization
# The Sponsor button, with the links in .github/FUNDING.yml
$node = (gh api "repos/$Repository" | ConvertFrom-Json).node_id
gh api graphql -f id=$node -f query='mutation($id:ID!){updateRepository(input:{repositoryId:$id,hasSponsorshipsEnabled:true}){clientMutationId}}' --silent

Invoke-Gh api -X PUT "repos/$Repository/vulnerability-alerts"
Invoke-Gh api -X PUT "repos/$Repository/automated-security-fixes"
Invoke-Gh api -X PUT "repos/$Repository/private-vulnerability-reporting"
# One by one, because GitHub refuses the whole request if one of them is not free for the repository.
foreach ($name in 'secret_scanning', 'secret_scanning_push_protection', 'secret_scanning_non_provider_patterns', 'secret_scanning_ai_detection') {
    "{""security_and_analysis"":{""$name"":{""status"":""enabled""}}}" | gh api -X PATCH "repos/$Repository" --input - --silent
}
# Nobody can change the files or the tag of a published release. A tag that was published once can never be used again, not even in a new repository of this name.
if (-not (gh repo view $Repository --json isPrivate | ConvertFrom-Json).isPrivate) { Invoke-Gh api -X PUT "repos/$Repository/immutable-releases" }
'{"default_workflow_permissions":"read","can_approve_pull_request_reviews":false}' | gh api -X PUT "repos/$Repository/actions/permissions/workflow" --input -

foreach ($label in @(
    @('bug', 'C42336', 'Something is broken'), @('feature', '7A4FF0', 'A new feature'), @('hardware', '1F6FEB', 'How it runs with a deck or a system'),
    @('translation', '2DA44E', 'A text in some language'), @('dependencies', '57606A', 'A library or an action'), @('ignore-for-release', 'CFD3D7', 'Not in the release notes'))) {
    Invoke-Gh label create $label[0] --color $label[1] --description $label[2] --force --repo $Repository
}

# The labels GitHub adds to every new repository and nobody uses here.
$labels = (gh label list --repo $Repository --limit 100 --json name | ConvertFrom-Json).name
foreach ($name in 'idea', 'enhancement', 'question', 'documentation', 'invalid', 'accessibility') { if ($labels -contains $name) { Invoke-Gh label delete $name --yes --repo $Repository } }

# Workflows of contributors only start after a look at the change, and every action is pinned to a commit.
'{"approval_policy":"all_external_contributors"}' | gh api -X PUT "repos/$Repository/actions/permissions/fork-pr-contributor-approval" --input - --silent
'{"enabled":true,"allowed_actions":"all","sha_pinning_required":true}' | gh api -X PUT "repos/$Repository/actions/permissions" --input - --silent

function Set-Ruleset([string]$Name, [string]$Json) {
    $id = (gh api "repos/$Repository/rulesets" | ConvertFrom-Json) | Where-Object name -eq $Name | Select-Object -ExpandProperty id
    if ($id) { $Json | gh api -X PUT "repos/$Repository/rulesets/$id" --input - --silent } else { $Json | gh api -X POST "repos/$Repository/rulesets" --input - --silent }
    if ($LASTEXITCODE -ne 0) { Write-Warning "The ruleset $Name was not saved" }
}

# Changes reach main only through a pull request that builds and that the owner has approved. Role 5 is the admin, the only one who can go around it.
Set-Ruleset 'main' @'
{"name":"main","target":"branch","enforcement":"active","conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"],"exclude":[]}},
 "bypass_actors":[{"actor_id":5,"actor_type":"RepositoryRole","bypass_mode":"always"}],
 "rules":[{"type":"creation"},{"type":"update"},{"type":"deletion"},{"type":"non_fast_forward"},{"type":"required_linear_history"},
 {"type":"pull_request","parameters":{"required_approving_review_count":1,"dismiss_stale_reviews_on_push":true,"require_code_owner_review":true,"require_last_push_approval":true,"required_review_thread_resolution":true,"allowed_merge_methods":["squash"]}},
 {"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":false,"required_status_checks":[{"context":"build"},{"context":"issue"}]}}]}
'@

# A tag like v1.0.0 belongs to a release, so only the owner can make, move or delete one.
Set-Ruleset 'releases' @'
{"name":"releases","target":"tag","enforcement":"active","conditions":{"ref_name":{"include":["refs/tags/v*"],"exclude":[]}},
 "bypass_actors":[{"actor_id":5,"actor_type":"RepositoryRole","bypass_mode":"always"}],
 "rules":[{"type":"creation"},{"type":"update"},{"type":"deletion"}]}
'@

$security = (gh api "repos/$Repository" | ConvertFrom-Json).security_and_analysis
Write-Host "Secret scanning: $($security.secret_scanning.status), push protection: $($security.secret_scanning_push_protection.status), other patterns: $($security.secret_scanning_non_provider_patterns.status), AI detection: $($security.secret_scanning_ai_detection.status)"
Write-Host "Done. By hand, because GitHub has no command for it:"
Write-Host "- Dependabot malware alerts: https://github.com/$Repository/settings/security_analysis"
Write-Host "- Social preview, docs/images/social-preview.png: https://github.com/$Repository/settings"
Write-Host "- Untick Packages next to About on the front page"
