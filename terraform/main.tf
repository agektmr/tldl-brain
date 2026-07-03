# Auto-generated from ../firestore.indexes.json
# Update the JSON file and run `terraform apply` to keep indexes in sync.

locals {
  indexes_json = jsondecode(file("${path.module}/../firestore.indexes.json"))
  indexes      = local.indexes_json.indexes
}

resource "google_firestore_index" "composite" {
  for_each = {
    for idx in local.indexes :
    "${idx.collectionGroup}__${md5(jsonencode(idx.fields))}" => idx
  }

  project     = var.project_id
  database    = "(default)"
  collection  = each.value.collectionGroup
  query_scope = each.value.queryScope

  dynamic "fields" {
    for_each = each.value.fields
    content {
      field_path   = lookup(fields.value, "fieldPath", null)
      order        = lookup(fields.value, "order", null)
      array_config = lookup(fields.value, "arrayConfig", null)
    }
  }
}
