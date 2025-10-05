# ADMIN PANEL

Thanks to **AdminJS** and a custom-coded raw sql adapter, every admin has an option to access and manipulate main data in the database using a simple UI.
*Note*: All restrictions that exist in the API are also enforced here (e.g., admins can’t edit the title/content of posts they don’t own; content owners can edit their own items; locked/status rules apply, etc.).

# Sign in
Once you've launched your app and opened [Link](http://localhost:4000)
You're gonna see something like this:
![AdminJS Login](img/adminjsLogin.png)

Log in with your *admin credentials*. The app won't let you in if you have status: user.

# Navigation
You're gonna see some premade AdminJS development links, which are irrelevant for you.
To access lists of data use the left sidebar to jump between resources: Users, Posts, Comments, Categories, Post Likes, Comment Likes.
![Navigation](img/adminjsNavigation.png)

# Creating records
Click Create new on any resource list, fill in required fields, and save.
![Create](img/adminjsCreate.png)
*Note*: If a post is locked, new comments can’t be created for it.

# Editing records & deleting records
While on the list, hover over three dot symbol on the right to see the editing and delete options.
![Edit](img/adminjsEdit.png)

*If you see validation messages (e.g., “Category not found” or “Invalid status”), correct the form inputs.
If a post is locked, unlock it first to perform restricted actions (where allowed).

# Deleting in bulk
Select multiple rows, then use the Delete button above the list to delete multiple.
If you tick near a like entry under a specific post it will automatically select all likes under these post to delete all of them. If you want to delete just a single like, use the drop down on the right like before.
![Delete (row menu)](img/adminjsDeleteAll.png)
![Bulk Delete](img/adminjsDeleteBulk.png)


**NOTE**
Due to limited control over the open-source stack, the panel may occasionally log unpredictable errors in the server console. In practice, these usually don’t interfere with creating, editing, or deleting records. Also the filter button is just a standard button provided by AdminJS and it sadly doesn't actually work with this adapter.