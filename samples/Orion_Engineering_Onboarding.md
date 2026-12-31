# Orion Dynamics — Engineering Onboarding Guide

## Development Environment

New engineers receive access to GitHub Enterprise, Jira, and the Helios staging cluster on their first day.
The standard toolchain is Python 3.12, Node.js 22 and Terraform 1.9. All services are deployed to Kubernetes
(EKS) through the Argo CD GitOps pipeline.

## Code Review

Every pull request requires at least two approvals, one of which must come from a code owner of the affected
service. Pull requests should be smaller than 400 changed lines where possible. Merges to the main branch are
blocked unless all CI checks pass, including unit tests, the SAST scan, and dependency vulnerability checks.

## On-call

Engineers join the on-call rotation after completing 90 days of employment. Rotations last one week, starting
on Monday at 10:00. On-call engineers receive a stipend of USD 500 per week of on-call duty. Pages must be
acknowledged within 10 minutes. The incident commander for SEV-1 incidents is always the engineering manager
on call.

## Deployment Windows

Production deployments are allowed Monday to Thursday between 09:00 and 16:00 Pacific time. Deployments on
Fridays, weekends and public holidays require approval from the VP of Engineering. A change freeze applies
from December 18 to January 4 each year.
