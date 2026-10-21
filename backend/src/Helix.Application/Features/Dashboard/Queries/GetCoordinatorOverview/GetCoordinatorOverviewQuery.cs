using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Classes.Common;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;

public record GetCoordinatorOverviewQuery(ClassSetupIssueFilter SetupIssue = ClassSetupIssueFilter.All,
    bool IncludeLegacyAnalytics = true) : IRequest<CoordinatorOverviewDto>;
