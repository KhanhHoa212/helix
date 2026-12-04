using System.Collections;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;
using Moq;

namespace Helix.UnitTests.TestSupport;

internal static class MockDbSetFactory
{
    public static Mock<Helix.Application.Contracts.Persistence.IApplicationDbContext> CreateContext()
    {
        var context = new Mock<Helix.Application.Contracts.Persistence.IApplicationDbContext>();
        context.SetupGet(c => c.TimetableConfigurations)
            .Returns(Create<Helix.Domain.Entities.TimetableConfiguration>([]).Object);
        return context;
    }

    public static Mock<DbSet<T>> Create<T>(IList<T> data, bool evaluateEfConstants = false)
        where T : class
    {
        var queryable = data.AsQueryable();
        var mock = new Mock<DbSet<T>>();

        mock.As<IAsyncEnumerable<T>>()
            .Setup(source => source.GetAsyncEnumerator(It.IsAny<CancellationToken>()))
            .Returns((CancellationToken _) => new TestAsyncEnumerator<T>(data.GetEnumerator()));

        mock.As<IQueryable<T>>().Setup(source => source.Provider)
            .Returns(new TestAsyncQueryProvider<T>(queryable.Provider, evaluateEfConstants));
        mock.As<IQueryable<T>>().Setup(source => source.Expression).Returns(queryable.Expression);
        mock.As<IQueryable<T>>().Setup(source => source.ElementType).Returns(queryable.ElementType);
        mock.As<IQueryable<T>>().Setup(source => source.GetEnumerator()).Returns(() => data.GetEnumerator());

        mock.Setup(set => set.Add(It.IsAny<T>()))
            .Callback<T>(entity => data.Add(entity));

        return mock;
    }

    private sealed class TestAsyncQueryProvider<TEntity>(IQueryProvider inner, bool evaluateEfConstants) : IAsyncQueryProvider
    {
        public IQueryable CreateQuery(Expression expression) =>
            new TestAsyncEnumerable<TEntity>(ForMemory(expression), evaluateEfConstants);

        public IQueryable<TElement> CreateQuery<TElement>(Expression expression) =>
            new TestAsyncEnumerable<TElement>(ForMemory(expression), evaluateEfConstants);

        private Expression ForMemory(Expression expression) =>
            evaluateEfConstants ? new EfConstantVisitor().Visit(expression) : expression;

        public object? Execute(Expression expression) => inner.Execute(expression);

        public TResult Execute<TResult>(Expression expression) => inner.Execute<TResult>(expression);

        public TResult ExecuteAsync<TResult>(Expression expression, CancellationToken cancellationToken = default)
        {
            var resultType = typeof(TResult).GetGenericArguments()[0];
            var result = typeof(IQueryProvider)
                .GetMethods()
                .Single(method => method.Name == nameof(IQueryProvider.Execute)
                    && method.IsGenericMethod
                    && method.GetParameters().Length == 1)
                .MakeGenericMethod(resultType)
                .Invoke(inner, new object[] { expression });

            return (TResult)typeof(Task)
                .GetMethod(nameof(Task.FromResult))!
                .MakeGenericMethod(resultType)
                .Invoke(null, new[] { result })!;
        }
    }

    private sealed class EfConstantVisitor : ExpressionVisitor
    {
        // EF.Constant controls SQL parameterization and has no effect on an in-memory value.
        protected override Expression VisitMethodCall(MethodCallExpression node) =>
            node.Method.DeclaringType == typeof(EF) && node.Method.Name == nameof(EF.Constant)
                ? Visit(node.Arguments[0])
                : base.VisitMethodCall(node);
    }

    private sealed class TestAsyncEnumerable<T>(Expression expression, bool evaluateEfConstants)
        : EnumerableQuery<T>(expression), IAsyncEnumerable<T>, IQueryable<T>
    {
        IQueryProvider IQueryable.Provider => new TestAsyncQueryProvider<T>(this, evaluateEfConstants);

        public IAsyncEnumerator<T> GetAsyncEnumerator(CancellationToken cancellationToken = default) =>
            new TestAsyncEnumerator<T>(((IEnumerable<T>)this).GetEnumerator());
    }

    private sealed class TestAsyncEnumerator<T> : IAsyncEnumerator<T>
    {
        private readonly IEnumerator<T> _inner;

        public TestAsyncEnumerator(IEnumerator<T> inner)
        {
            _inner = inner;
        }

        public T Current => _inner.Current;

        public ValueTask<bool> MoveNextAsync() => new(_inner.MoveNext());

        public ValueTask DisposeAsync()
        {
            _inner.Dispose();
            return ValueTask.CompletedTask;
        }
    }
}
