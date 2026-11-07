using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentJobSource : BaseEntity
{
    public long ContentJobId { get; set; }
    public long DocumentVersionId { get; set; }
    public int DisplayOrder { get; set; }
}
