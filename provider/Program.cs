using Microsoft.AspNetCore.WebUtilities;
using System.Text;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:0");
var app = builder.Build();

var release = app.Configuration["CATALOGUE_RELEASE"] ?? "corrected";
if (release is not ("candidate" or "corrected"))
{
    throw new InvalidOperationException("Use candidate or corrected for CATALOGUE_RELEASE.");
}

// This fixed collection is in ascending product ID order for both pagination schemes.
Product[] catalogue =
[
    new("P-001", "Sample Carton"),
    new("P-002", "Foam Sleeve"),
    new("P-003", "Packing Wrap"),
    new("P-004", "Kraft Mailer"),
    new("P-005", "Label Roll")
];

app.MapGet("/v1/catalogue", (int page = 1, int pageSize = 2) =>
{
    if (page < 1 || !ValidPageSize(pageSize))
    {
        return Results.BadRequest(new { error = "Use a positive page and a page size between 1 and 100." });
    }

    var offset = (long)(page - 1) * pageSize;
    var items = offset >= catalogue.Length ? [] : catalogue.Skip((int)offset).Take(pageSize).ToArray();
    var more = offset + items.Length < catalogue.Length;
    if (release == "candidate")
    {
        return Results.Ok(new CursorPage(items, more ? EncodeCursor(items[^1].Id) : null));
    }

    return Results.Ok(new LegacyPage(items, more ? page + 1 : null));
});

app.MapGet("/v2/catalogue", (string? cursor, int pageSize = 2) =>
{
    if (!ValidPageSize(pageSize))
    {
        return Results.BadRequest(new { error = "Use a page size between 1 and 100." });
    }

    var offset = 0;
    if (cursor is not null)
    {
        // Accept only tokens from this fixture's ordered sequence. Callers use them as opaque strings.
        var index = Array.FindIndex(catalogue, item => EncodeCursor(item.Id) == cursor);
        if (index < 0)
        {
            return Results.BadRequest(new { error = "The cursor is not valid for this catalogue." });
        }

        offset = index + 1;
    }

    var items = catalogue.Skip(offset).Take(pageSize).ToArray();
    var more = offset + items.Length < catalogue.Length;
    return Results.Ok(new CursorPage(items, more ? EncodeCursor(items[^1].Id) : null));
});
app.Run();

static bool ValidPageSize(int pageSize) => pageSize is >= 1 and <= 100;
static string EncodeCursor(string productId) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(productId));

internal sealed record Product(string Id, string Name);
internal sealed record LegacyPage(Product[] Items, int? NextPage);
internal sealed record CursorPage(Product[] Items, string? NextCursor);
